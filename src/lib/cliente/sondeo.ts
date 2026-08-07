// =====================================================================
// src/lib/cliente/sondeo.ts — sondeo (polling) reutilizable.
//
// CONTRATO seccion 7.4:
//  - setTimeout encadenado, NUNCA setInterval (no acumula peticiones si
//    la red esta lenta y no deja timers sueltos en la tele encendida
//    ocho horas seguidas).
//  - Se pausa con document.visibilityState === 'hidden' y se reanuda al
//    volver, con una vuelta inmediata.
//  - Error de red: reintento 3 -> 6 -> 12 -> 30 s (tope) y aviso
//    "Sin conexion — reintentando…". Al recuperarse se apaga solo.
//  - Cada fetch lleva AbortController con corte a los 10 s, para que una
//    peticion colgada no bloquee la cadena.
//  - Cada respuesta trae ahora_ms: el desfase con el reloj local se
//    recalcula en cada vuelta, asi un reloj torcido se corrige solo.
//
// Este archivo NO usa runas: es un .ts normal y tiene que poder
// importarse desde cualquier lado. El estado reactivo lo arma quien lo
// llama (una pagina o src/lib/cliente/almacen.ts) desde las devoluciones
// de llamada.
// =====================================================================

import { INTERPOLACION_MINUTOS_MS } from '$lib/constantes';
import type { ErrorAPI, Respuesta } from '$lib/tipos';

/** Espera antes de reintentar, segun cuantos fallos seguidos van. */
export const ESPERAS_REINTENTO_MS = [3_000, 6_000, 12_000, 30_000] as const;

/** Una peticion que pasa de esto se aborta: la cadena no se queda colgada. */
export const CORTE_PETICION_MS = 10_000;

/** Texto unico del aviso de red. CONTRATO seccion 8.9. */
export const AVISO_SIN_CONEXION = 'Sin conexión — reintentando…';

export interface OpcionesSondeo<T> {
	/** Direccion fija, o funcion que la recalcula en cada vuelta. */
	url: string | (() => string);
	/** Milisegundos entre vueltas cuando todo va bien. */
	cadaMs: number;
	/** Llega la respuesta buena. `ahoraMs` es el reloj del SERVIDOR. */
	alRecibir: (datos: T, ahoraMs: number) => void;
	/** El servidor contesto pero con ok:false. No es falla de red. */
	alRechazar?: (error: ErrorAPI, ahoraMs: number) => void;
	/** Cambio el estado de conexion. `true` = mostrar la banda de aviso. */
	alCambiarConexion?: (sinConexion: boolean) => void;
	/** Si devuelve true se salta la vuelta sin romper la cadena. */
	pausado?: () => boolean;
	/** `false` para no arrancar solo; despues se llama refrescar(). */
	arrancar?: boolean;
}

export interface Sondeo {
	/** Fuerza una vuelta ahora mismo, aunque toque esperar. */
	refrescar(): Promise<void>;
	/** Corta todo: temporizador, peticion en vuelo y escuchas. Idempotente. */
	detener(): void;
	/** ahora_ms del servidor menos Date.now() del navegador, ultima medicion. */
	readonly desfaseMs: number;
	/** Reloj del servidor estimado, para repintar minutos entre vueltas. */
	ahora(): number;
	/** true mientras la ultima vuelta haya fallado por red. */
	readonly sinConexion: boolean;
}

const hayNavegador = () => typeof document !== 'undefined';

const estaOculto = () => hayNavegador() && document.visibilityState === 'hidden';

/**
 * Arranca un sondeo. Devuelve el mando para detenerlo.
 * En Svelte se llama dentro de onMount y se detiene en el retorno:
 *
 *   onMount(() => {
 *     const s = sondear<DatosCocina>({ ... });
 *     return () => s.detener();
 *   });
 */
export function sondear<T>(opciones: OpcionesSondeo<T>): Sondeo {
	let temporizador: ReturnType<typeof setTimeout> | null = null;
	let controlador: AbortController | null = null;
	let vivo = true;
	let enVuelo = false;
	let fallosSeguidos = 0;
	let desfaseMs = 0;
	let sinConexion = false;

	const resolverUrl = () => (typeof opciones.url === 'function' ? opciones.url() : opciones.url);

	function limpiarTemporizador(): void {
		if (temporizador !== null) {
			clearTimeout(temporizador);
			temporizador = null;
		}
	}

	function programar(esperaMs: number): void {
		limpiarTemporizador();
		if (!vivo) return;
		temporizador = setTimeout(() => {
			temporizador = null;
			void vuelta();
		}, esperaMs);
	}

	function marcarConexion(sin: boolean): void {
		if (sin === sinConexion) return;
		sinConexion = sin;
		opciones.alCambiarConexion?.(sin);
	}

	async function vuelta(forzada = false): Promise<void> {
		if (!vivo || enVuelo) return;

		// Pestana escondida: no se reprograma nada. El oyente de
		// visibilidad dispara la vuelta al volver, asi no queda ni un
		// timer corriendo mientras nadie mira.
		if (!forzada && estaOculto()) return;

		// Pausa logica de quien llama (por ejemplo, hoja de edicion abierta).
		if (!forzada && opciones.pausado?.() === true) {
			programar(opciones.cadaMs);
			return;
		}

		enVuelo = true;
		const abortador = new AbortController();
		controlador = abortador;
		const corte = setTimeout(() => abortador.abort(), CORTE_PETICION_MS);

		try {
			const respuesta = await fetch(resolverUrl(), {
				signal: abortador.signal,
				headers: { accept: 'application/json' },
				cache: 'no-store'
			});
			const sobre = (await respuesta.json()) as Respuesta<T>;
			if (!vivo) return;

			// El navegador nunca usa su propio reloj para los minutos.
			desfaseMs = sobre.ahora_ms - Date.now();
			fallosSeguidos = 0;
			marcarConexion(false);

			if (sobre.ok) opciones.alRecibir(sobre.datos, sobre.ahora_ms);
			else opciones.alRechazar?.(sobre.error, sobre.ahora_ms);

			programar(opciones.cadaMs);
		} catch {
			if (!vivo) return;
			marcarConexion(true);
			const indice = Math.min(fallosSeguidos, ESPERAS_REINTENTO_MS.length - 1);
			fallosSeguidos += 1;
			programar(ESPERAS_REINTENTO_MS[indice]);
		} finally {
			clearTimeout(corte);
			if (controlador === abortador) controlador = null;
			enVuelo = false;
		}
	}

	function alCambiarVisibilidad(): void {
		if (!vivo) return;
		if (estaOculto()) {
			// No se aborta la peticion en vuelo: abortarla se veria como
			// caida de red y encenderia la banda de aviso sin motivo.
			limpiarTemporizador();
		} else {
			limpiarTemporizador();
			void vuelta();
		}
	}

	function detener(): void {
		if (!vivo) return;
		vivo = false;
		limpiarTemporizador();
		controlador?.abort();
		controlador = null;
		if (hayNavegador()) {
			document.removeEventListener('visibilitychange', alCambiarVisibilidad);
		}
	}

	if (hayNavegador()) {
		document.addEventListener('visibilitychange', alCambiarVisibilidad);
		if (opciones.arrancar !== false) void vuelta();
	}

	return {
		refrescar: () => vuelta(true),
		detener,
		get desfaseMs() {
			return desfaseMs;
		},
		get sinConexion() {
			return sinConexion;
		},
		ahora: () => Date.now() + desfaseMs
	};
}

export interface Reloj {
	detener(): void;
}

/**
 * Latido para repintar los minutos ENTRE sondeos (CONTRATO seccion 7.2).
 * setTimeout encadenado, igual que el sondeo, y tambien se duerme con la
 * pestana escondida. No pide datos: solo avisa que toca recalcular.
 */
export function crearReloj(alLatir: () => void, cadaMs: number = INTERPOLACION_MINUTOS_MS): Reloj {
	let temporizador: ReturnType<typeof setTimeout> | null = null;
	let vivo = true;

	function limpiar(): void {
		if (temporizador !== null) {
			clearTimeout(temporizador);
			temporizador = null;
		}
	}

	function programar(): void {
		limpiar();
		if (!vivo || estaOculto()) return;
		temporizador = setTimeout(() => {
			temporizador = null;
			if (!vivo) return;
			alLatir();
			programar();
		}, cadaMs);
	}

	function alCambiarVisibilidad(): void {
		if (!vivo) return;
		if (estaOculto()) {
			limpiar();
		} else {
			alLatir();
			programar();
		}
	}

	function detener(): void {
		if (!vivo) return;
		vivo = false;
		limpiar();
		if (hayNavegador()) {
			document.removeEventListener('visibilitychange', alCambiarVisibilidad);
		}
	}

	if (hayNavegador()) {
		document.addEventListener('visibilitychange', alCambiarVisibilidad);
		programar();
	}

	return { detener };
}
