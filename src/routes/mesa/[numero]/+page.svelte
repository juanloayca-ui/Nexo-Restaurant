<script lang="ts">
	// =================================================================
	// PANTALLA 2 — MESA ABIERTA (celular Android del mesero).
	//
	// Tres zonas, tal como manda el CONTRATO seccion 8.2:
	//   ARRIBA   lo ya pedido, con estado, descripcion y aviso de olvido.
	//   AL MEDIO la carta del turno, para agregar mas (A-Z, con las
	//            bebidas en su propia pestana).
	//   ABAJO    barra fija con el total, "Enviar a cocina",
	//            "Agregar bebida" y "Cobrar y cerrar mesa".
	//
	// TRES TOQUES para el flujo principal: la mesa ya se toco en el
	// salon (1), aqui se toca un plato de la carta (2) y se toca
	// "Enviar a cocina" (3). Cantidad, descripcion, edicion y anulacion
	// viven un nivel mas abajo, en la hoja que sube, y son opcionales.
	// "¿Cuantos comen?" NUNCA bloquea el envio (seccion 8.1).
	// =================================================================
	import { onMount, untrack } from 'svelte';

	import { goto } from '$app/navigation';

	import { borrarCartaManual, fijarCartaManual, leerCartaManual } from '$lib/cartaManual';
	import { crearReloj, sondear } from '$lib/cliente/sondeo';
	import AvisoSabado from '$lib/componentes/AvisoSabado.svelte';
	import BandaConexion from '$lib/componentes/BandaConexion.svelte';
	import BarraInferior from '$lib/componentes/BarraInferior.svelte';
	import Boton from '$lib/componentes/Boton.svelte';
	import FilaItem from '$lib/componentes/FilaItem.svelte';
	import HojaEditarItem from '$lib/componentes/HojaEditarItem.svelte';
	import ListaCarta from '$lib/componentes/ListaCarta.svelte';
	import SelectorCarta from '$lib/componentes/SelectorCarta.svelte';
	import { REFRESCO_MESA_MS } from '$lib/constantes';
	import {
		edadComanda,
		ETIQUETA_COMENSALES,
		ETIQUETA_ENVIAR,
		ETIQUETA_CANCELAR,
		ETIQUETA_ESTADO_MESA,
		ETIQUETA_LIBERAR,
		ETIQUETA_POR_COBRAR,
		formatearComensales,
		formatearHoraLima,
		formatearMinutos,
		formatearSillas,
		formatearSoles,
		minutosDesde
	} from '$lib/formato';
	import type {
		Carta,
		CartaId,
		CartaManual,
		CodigoError,
		CuerpoEditarItem,
		DatosCarta,
		DatosCobrar,
		DatosMesa,
		DatosProductoCarta,
		ItemDTO,
		MesaDetalleDTO,
		Producto,
		Respuesta,
		RespuestaOk,
		SugerenciaCarta,
		VentaDTO
	} from '$lib/tipos';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const CORTE_PETICION_MS = 10_000;
	const COMENSALES_SUGERIDOS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12];

	/** Error de la API: ya trae el mensaje redactado en espanol. */
	class FalloAPI extends Error {
		codigo: CodigoError;
		constructor(codigo: CodigoError, mensaje: string) {
			super(mensaje);
			this.codigo = codigo;
		}
	}

	// --- Estado reactivo ---------------------------------------------
	// untrack: de "data" solo interesa el valor con el que llego la
	// pagina. Despues manda el sondeo; el cambio de mesa se atiende
	// aparte, en el $effect del final.
	let mesa = $state<MesaDetalleDTO | null>(untrack(() => data.mesa));
	let cartas = $state<Record<CartaId, Carta> | null>(untrack(() => data.cartas));
	let sugerencia = $state<SugerenciaCarta | null>(untrack(() => data.sugerencia));
	let manual = $state<CartaManual | null>(null);
	let ahoraMs = $state<number>(untrack(() => data.ahora_ms));

	// DOS AVISOS, NO UNO. El del sondeo se apaga solo cuando vuelve la
	// senal; el de una ACCION del mesero (enviar, anular, cobrar, liberar)
	// se queda hasta que el mesero toque otra cosa. Antes habia uno solo y
	// el sondeo lo borraba a los 5 segundos: el mesero tocaba "Enviar a
	// cocina", fallaba, y el aviso se esfumaba antes de que lo leyera.
	let fallo = $state<string | null>(null);
	let falloSondeo = $state<string | null>(untrack(() => data.fallo));
	let sinConexion = $state(false);
	let ocupado = $state(false);
	/** Codigo del producto que se esta mandando ahora mismo. */
	let codigoEnviando = $state<string | null>(null);
	let idEnEdicion = $state<number | null>(null);
	let guardandoItem = $state(false);
	let productoDisponibilidad = $state<Producto | null>(null);
	let cambiandoDisponibilidad = $state(false);
	let ventaCerrada = $state<VentaDTO | null>(null);
	let mostrarComensales = $state(false);
	let preguntarBorradores = $state(false);
	let zonaCartaElemento = $state<HTMLElement | undefined>(undefined);

	/** Reloj del servidor menos el del celular. Lo mantiene el sondeo. */
	let desfase = 0;
	let relojSalida: ReturnType<typeof setTimeout> | undefined;
	let numeroCargado = untrack(() => data.numero);
	let refrescandoCarta = false;

	// --- Derivados ---------------------------------------------------
	const numero = $derived(data.numero);
	const cartaActiva = $derived(manual ? manual.carta_id : sugerencia ? sugerencia.carta_id : null);
	const carta = $derived(cartaActiva && cartas ? cartas[cartaActiva] : null);
	/** Defensa visual: una respuesta antigua tampoco puede volver a dibujar anulados. */
	const comandas = $derived(
		mesa
			? mesa.comandas
					.map((comanda) => ({
						...comanda,
						items: comanda.items.filter((item) => !item.anulado)
					}))
					.filter((comanda) => comanda.items.length > 0)
			: []
	);
	const borradores = $derived(mesa ? mesa.borradores.filter((item) => !item.anulado) : []);
	const hayBorradores = $derived(borradores.length > 0);
	const haySesion = $derived(mesa !== null && mesa.sesion_id !== null);
	const totalMostrado = $derived(mesa ? mesa.total_con_borradores_centavos : 0);
	/** No cargo la mesa: no es lo mismo que una mesa vacia y no se dice igual. */
	const noCargo = $derived(mesa === null);
	const vacia = $derived(mesa !== null && comandas.length === 0 && borradores.length === 0);
	const itemEnEdicion = $derived(
		idEnEdicion === null || mesa === null ? null : buscarItem(mesa, idEnEdicion)
	);
	function buscarItem(detalle: MesaDetalleDTO, id: number): ItemDTO | null {
		for (const borrador of detalle.borradores) {
			if (!borrador.anulado && borrador.id === id) return borrador;
		}
		for (const comanda of detalle.comandas) {
			for (const item of comanda.items) {
				if (!item.anulado && item.id === id) return item;
			}
		}
		return null;
	}

	// --- Cambio manual de carta (localStorage, solo este navegador) ---
	// Las reglas viven en $lib/cartaManual (CONTRATO seccion 3.15 y 6):
	// UNA sola copia para las dos pantallas del mesero. Esta pagina
	// llevaba la suya propia, calcada de la del salon; en cuanto una de
	// las dos cambiara, un celular abriria una carta y el otro, otra.
	function sincronizarManual(): void {
		if (!sugerencia) return;
		const vigente = leerCartaManual(sugerencia.jornada_local);
		const idVigente = vigente ? vigente.carta_id : null;
		const idActual = manual ? manual.carta_id : null;
		if (idVigente !== idActual) manual = vigente;
	}

	function elegirCarta(elegida: CartaId): void {
		if (!sugerencia) return;
		manual = fijarCartaManual(elegida, sugerencia.jornada_local);
	}

	function volverAutomatica(): void {
		borrarCartaManual();
		manual = null;
	}

	// --- Peticiones de escritura --------------------------------------
	async function pedirAPI<T>(url: string, init?: RequestInit): Promise<RespuestaOk<T>> {
		const abortador = new AbortController();
		const corte = setTimeout(() => abortador.abort(), CORTE_PETICION_MS);
		try {
			const opciones: RequestInit = { ...init, signal: abortador.signal, cache: 'no-store' };
			if (init && init.body) {
				opciones.headers = { 'content-type': 'application/json', accept: 'application/json' };
			}
			const respuesta = await fetch(url, opciones);
			let sobre: Respuesta<T>;
			try {
				sobre = (await respuesta.json()) as Respuesta<T>;
			} catch {
				throw new FalloAPI('ERROR_INTERNO', 'El servidor respondió algo que no entendí.');
			}
			if (!sobre.ok) throw new FalloAPI(sobre.error.codigo, sobre.error.mensaje);
			desfase = sobre.ahora_ms - Date.now();
			ahoraMs = sobre.ahora_ms;
			return sobre;
		} finally {
			clearTimeout(corte);
		}
	}

	function mensajeDe(problema: unknown): string {
		if (problema instanceof FalloAPI) return problema.message;
		if (problema instanceof DOMException && problema.name === 'AbortError') {
			// NO se le dice "vuelve a intentar" a secas: el servidor pudo haber
			// anotado el plato antes de que se cortara la respuesta, y repetir
			// el toque le SUMA la cantidad al mismo renglon (CONTRATO 3.3). El
			// mesero terminaba cobrando dos lomos y la cocina preparando dos.
			// La lista de arriba ya se acaba de releer: que la mire.
			return 'No sé si el pedido llegó. Mira la lista de arriba antes de repetir.';
		}
		return 'No pude conectarme. Revisa la señal y vuelve a intentar.';
	}

	async function refrescarMesa(): Promise<void> {
		const sobre = await pedirAPI<DatosMesa>(`/api/mesa/${numero}`);
		mesa = sobre.datos.mesa;
	}

	async function refrescarCarta(): Promise<void> {
		if (refrescandoCarta) return;
		refrescandoCarta = true;
		try {
			const sobre = await pedirAPI<DatosCarta>('/api/carta');
			cartas = sobre.datos.cartas;
			sugerencia = sobre.datos.sugerencia;
			sincronizarManual();
		} finally {
			refrescandoCarta = false;
		}
	}

	function actualizarProductoLocal(actualizado: Producto): void {
		if (!cartas) return;
		for (const cartaActual of Object.values(cartas)) {
			for (const categoria of cartaActual.categorias) {
				const indice = categoria.productos.findIndex((producto) => producto.codigo === actualizado.codigo);
				if (indice >= 0) categoria.productos[indice] = actualizado;
			}
		}
	}

	/**
	 * Envoltorio comun: bloquea, muestra el fallo en espanol y refresca.
	 *
	 * DEVUELVE SI LA ACCION SALIO BIEN. Quien lo llama TIENE que mirarlo:
	 * antes se encadenaba un .then() que daba el exito por hecho y cerraba
	 * la hoja —o navegaba al salon— aunque la peticion hubiera fallado. El
	 * mesero veia la hoja cerrarse y creia que el plato quedo anulado.
	 *
	 * La mesa se relee TAMBIEN cuando la accion falla: si lo que se corto
	 * fue la respuesta y no la escritura, la pantalla tiene que mostrar lo
	 * que de verdad quedo en la base, no lo que el celular suponia.
	 */
	async function ejecutar(accion: () => Promise<void>): Promise<boolean> {
		if (ocupado) return false;
		ocupado = true;
		fallo = null;
		let salioBien = false;
		try {
			await accion();
			salioBien = true;
		} catch (problema) {
			fallo = mensajeDe(problema);
		}
		try {
			await refrescarMesa();
		} catch {
			// Sin señal tampoco se puede releer. El aviso ya está puesto.
		}
		ocupado = false;
		return salioBien;
	}

	// --- Acciones del mesero ------------------------------------------

	/**
	 * Lo que se manda como "comensales" en /enviar y /cobrar.
	 *
	 * Si este celular NO tiene el dato, el campo se OMITE: mandar null es
	 * decirle al servidor "borralo", y eso pisaba el "¿cuantos comen?" que
	 * el otro mesero acababa de anotar desde su celular (CONTRATO 3.6: "si
	 * viene, actualiza la sesion"). El dato solo viaja cuando es un numero.
	 */
	function cuerpoConComensales(extra: Record<string, unknown> = {}): string {
		const cuantos = mesa ? mesa.comensales : null;
		return JSON.stringify(cuantos === null ? extra : { ...extra, comensales: cuantos });
	}

	/** TOQUE 2 del flujo principal: cantidad 1, sin nota, sin preguntas. */
	function agregarProducto(producto: Producto): void {
		if (producto.agotado) return;
		if (!cartaActiva) {
			fallo = 'Elige primero una carta para poder agregar.';
			return;
		}
		if (ocupado) return;
		codigoEnviando = producto.codigo;
		void ejecutar(async () => {
			await pedirAPI(`/api/mesa/${numero}/items`, {
				method: 'POST',
				body: JSON.stringify({
					carta_id: cartaActiva,
					codigo: producto.codigo,
					cantidad: 1,
					nota: ''
				})
			});
		}).then(() => {
			codigoEnviando = null;
		});
	}

	function abrirDisponibilidad(producto: Producto): void {
		if (ocupado) return;
		productoDisponibilidad = producto;
	}

	function cambiarDisponibilidad(): void {
		const producto = productoDisponibilidad;
		if (!producto || cambiandoDisponibilidad) return;
		cambiandoDisponibilidad = true;
		fallo = null;
		void (async () => {
			try {
				const sobre = await pedirAPI<DatosProductoCarta>(
					`/api/productos/${encodeURIComponent(producto.codigo)}/agotado`,
					{ method: producto.agotado ? 'DELETE' : 'POST', body: '{}' }
				);
				actualizarProductoLocal(sobre.datos.producto);
				await refrescarCarta();
				productoDisponibilidad = null;
			} catch (problema) {
				fallo = mensajeDe(problema);
			} finally {
				cambiandoDisponibilidad = false;
			}
		})();
	}

	/** TOQUE 3 del flujo principal. */
	function enviarACocina(): void {
		if (!hayBorradores) {
			fallo = 'No hay nada nuevo que mandar a la cocina.';
			return;
		}
		void ejecutar(async () => {
			await pedirAPI(`/api/mesa/${numero}/enviar`, {
				method: 'POST',
				body: cuerpoConComensales()
			});
		});
	}

	/** Toque en la zona grande de un renglon ya enviado. */
	function alternarEntregado(item: ItemDTO): void {
		const entregado = item.estado !== 'ENTREGADO';
		void ejecutar(async () => {
			await pedirAPI(`/api/items/${item.id}/entregado`, {
				method: 'POST',
				body: JSON.stringify({ entregado })
			});
		});
	}

	function abrirEdicion(item: ItemDTO): void {
		idEnEdicion = item.id;
	}

	// Las tres acciones de la hoja cierran la hoja SOLO si salieron bien. Si
	// fallaron, la hoja se queda abierta con el aviso a la vista y el mesero
	// puede volver a tocar: cerrarla igual era mentirle.

	function guardarEdicion(cambios: CuerpoEditarItem): void {
		const id = idEnEdicion;
		if (id === null || ocupado) return;
		guardandoItem = true;
		void ejecutar(async () => {
			await pedirAPI(`/api/items/${id}`, { method: 'PATCH', body: JSON.stringify(cambios) });
		}).then((salioBien) => {
			guardandoItem = false;
			if (salioBien) idEnEdicion = null;
		});
	}

	function anularItem(): void {
		const id = idEnEdicion;
		if (id === null || ocupado) return;
		guardandoItem = true;
		void ejecutar(async () => {
			await pedirAPI(`/api/items/${id}/anular`, {
				method: 'POST',
				body: JSON.stringify({ anulado: true })
			});
		}).then((salioBien) => {
			guardandoItem = false;
			if (salioBien) idEnEdicion = null;
		});
	}

	function quitarBorrador(): void {
		const id = idEnEdicion;
		if (id === null || ocupado) return;
		guardandoItem = true;
		void ejecutar(async () => {
			await pedirAPI(`/api/items/${id}`, { method: 'DELETE' });
		}).then((salioBien) => {
			guardandoItem = false;
			if (salioBien) idEnEdicion = null;
		});
	}

	function pidieronLaCuenta(): void {
		void ejecutar(async () => {
			await pedirAPI(`/api/mesa/${numero}/por-cobrar`, { method: 'POST', body: '{}' });
		});
	}

	function anotarComensales(cuantos: number | null): void {
		mostrarComensales = false;
		void ejecutar(async () => {
			await pedirAPI(`/api/mesa/${numero}/comensales`, {
				method: 'POST',
				body: JSON.stringify({ comensales: cuantos })
			});
		});
	}

	async function cobrar(descartarBorradores: boolean): Promise<void> {
		preguntarBorradores = false;
		if (ocupado) return;
		ocupado = true;
		fallo = null;
		try {
			const sobre = await pedirAPI<DatosCobrar>(`/api/mesa/${numero}/cobrar`, {
				method: 'POST',
				body: cuerpoConComensales({ descartar_borradores: descartarBorradores })
			});
			ventaCerrada = sobre.datos.venta;
			// Se muestra el monto cobrado un momento y se vuelve solo al
			// salon; el enlace de la hoja permite adelantarse.
			relojSalida = setTimeout(() => void goto('/'), 2500);
		} catch (problema) {
			if (problema instanceof FalloAPI && problema.codigo === 'HAY_BORRADORES') {
				preguntarBorradores = true;
			} else {
				fallo = mensajeDe(problema);
			}
		} finally {
			ocupado = false;
		}
	}

	function liberarMesa(): void {
		// Solo se vuelve al salon si la mesa se solto DE VERDAD. Antes se
		// navegaba siempre: el servidor respondia 409 MESA_CON_CONSUMO, el
		// aviso moria con el componente y el mesero se iba creyendo que la
		// habia soltado. La mesa seguia ocupada.
		void ejecutar(async () => {
			await pedirAPI(`/api/mesa/${numero}/liberar`, { method: 'POST', body: '{}' });
		}).then((salioBien) => {
			if (salioBien) void goto('/');
		});
	}

	function cancelarPedido(): void {
		// El cliente se arrepintio y se fue. Anula todo y suelta la mesa de
		// un golpe, en vez de obligar al mesero a anular plato por plato.
		// Mismo cuidado que liberarMesa: solo se vuelve al salon si el
		// servidor confirmo, para no dejar al mesero creyendo que solto una
		// mesa que sigue ocupada.
		void ejecutar(async () => {
			await pedirAPI(`/api/mesa/${numero}/cancelar`, { method: 'POST', body: '{}' });
		}).then((salioBien) => {
			if (salioBien) void goto('/');
		});
	}

	function verBebidas(): void {
		const bebidas = document.getElementById('categoria-BEBIDA');
		(bebidas ?? zonaCartaElemento)?.scrollIntoView({ block: 'start' });
	}

	// --- Sondeo, latido de minutos y refresco de carta -----------------
	onMount(() => {
		desfase = untrack(() => data.ahora_ms) - Date.now();
		sincronizarManual();

		const sondeoMesa = sondear<DatosMesa>({
			url: () => `/api/mesa/${data.numero}`,
			cadaMs: REFRESCO_MESA_MS,
			// Mientras el mesero toca algo, o mira lo que acaba de cobrar,
			// no se le pisa la pantalla por debajo.
			pausado: () => ocupado || ventaCerrada !== null || idEnEdicion !== null,
			alRecibir: (datos, servidorMs) => {
				mesa = datos.mesa;
				ahoraMs = servidorMs;
				// Se apaga SOLO el aviso del sondeo. El de una accion del
				// mesero no se toca: es suyo y tiene que poder leerlo.
				falloSondeo = null;
				// La carta se refresca dentro del MISMO ciclo de sondeo de la mesa:
				// no nace otro temporizador y el otro celular ve los agotados solo.
				void refrescarCarta().catch(() => {
					// El estado de conexión principal lo gobierna el sondeo de la mesa.
				});
			},
			alRechazar: (error) => {
				falloSondeo = error.mensaje;
			},
			alCambiarConexion: (sin) => {
				sinConexion = sin;
			}
		});

		// Repintado de minutos ENTRE sondeos, siempre contra el reloj del
		// SERVIDOR corregido con el desfase (CONTRATO seccion 7.2).
		const reloj = crearReloj(() => {
			desfase = sondeoMesa.desfaseMs;
			ahoraMs = sondeoMesa.ahora();
		});

		return () => {
			sondeoMesa.detener();
			reloj.detener();
			clearTimeout(relojSalida);
		};
	});

	// Si se navega de una mesa a otra sin pasar por el salon, la pantalla
	// se recicla: hay que volver a partir de los datos nuevos.
	$effect(() => {
		if (data.numero === numeroCargado) return;
		numeroCargado = data.numero;
		mesa = data.mesa;
		cartas = data.cartas;
		sugerencia = data.sugerencia;
		ahoraMs = data.ahora_ms;
		fallo = null;
		falloSondeo = data.fallo;
		codigoEnviando = null;
		idEnEdicion = null;
		ventaCerrada = null;
		preguntarBorradores = false;
		mostrarComensales = false;
		productoDisponibilidad = null;
	});
</script>

<svelte:head>
	<title>Mesa {data.numero} — Sabores Andinos</title>
</svelte:head>

{#if !data.valido}
	<div class="pantalla-aviso">
		<h1>Esa mesa no existe</h1>
		<p>En el salón hay 11 mesas, de la 1 a la 11.</p>
		<a class="volver-grande tocable" href="/">Volver al salón</a>
	</div>
{:else}
	<div class="mesa">
		<header class="cabecera">
			<a class="volver tocable" href="/" aria-label="Volver al salón">←</a>

			<div class="titulo">
				<h1>Mesa {numero}</h1>
				<p class="detalle">
					{#if mesa}
						{formatearSillas(mesa.sillas)}
						{#if mesa.comensales}· {formatearComensales(mesa.comensales)}{/if}
						{#if mesa.minutos_ocupada > 0}· {formatearMinutos(mesa.minutos_ocupada)}{/if}
					{:else}
						Cargando…
					{/if}
				</p>
			</div>

			{#if mesa}
				<span
					class="estado"
					class:libre={mesa.estado === 'LIBRE'}
					class:cocina={mesa.estado === 'EN_COCINA'}
					class:comiendo={mesa.estado === 'COMIENDO'}
					class:cobrar={mesa.estado === 'POR_COBRAR'}
				>
					{ETIQUETA_ESTADO_MESA[mesa.estado]}
				</span>
			{/if}
		</header>

		{#if sugerencia}
			<div class="cinta-carta">
				<SelectorCarta
					{sugerencia}
					carta_id={cartaActiva}
					manual={manual !== null}
					onelegir={elegirCarta}
					onautomatica={volverAutomatica}
				/>
			</div>
		{/if}

		<BandaConexion sin_conexion={sinConexion} mensaje={fallo ?? falloSondeo} />

		{#if sugerencia && sugerencia.sin_servicio}
			<AvisoSabado
				{sugerencia}
				carta_id={manual ? manual.carta_id : null}
				onelegir={elegirCarta}
			/>
		{/if}

		<!-- ============ ARRIBA: lo que ya se pidió ============ -->
		<section class="zona" aria-label="Lo que ya se pidió">
			{#if noCargo}
				<!--
					Sin datos de la mesa NO se dice "no hay nada anotado": esa mesa
					puede tener cinco platos en cocina y el mesero se iría tranquilo.
				-->
				<p class="vacio">No pude leer esta mesa. Sigo intentando…</p>
			{:else if vacia}
				<p class="vacio">Todavía no hay nada anotado. Toca un plato de la carta para empezar.</p>
			{/if}

			{#each comandas as comanda (comanda.id)}
				{@const minutos = minutosDesde(comanda.enviada_en, ahoraMs)}
				{@const edad = edadComanda(minutos)}
				<article
					class="comanda"
					class:verde={edad === 'VERDE'}
					class:ambar={edad === 'AMBAR'}
					class:rojo={edad === 'ROJO'}
				>
					<header class="comanda-cabecera">
						<span class="comanda-hora">{formatearHoraLima(comanda.enviada_en)}</span>
						<span>{formatearMinutos(minutos)}</span>
					</header>
					<ul>
						{#each comanda.items as item (item.id)}
							<li>
								<!-- §8.3: el toque grande marca entregado; el lápiz abre la edición. -->
								<FilaItem
									{item}
									ahora_ms={ahoraMs}
									{ocupado}
									mostrar_precio
									onprincipal={() => alternarEntregado(item)}
									oneditar={() => abrirEdicion(item)}
								/>
							</li>
						{/each}
					</ul>
				</article>
			{/each}

			{#if hayBorradores}
				<article class="comanda borrador">
					<header class="comanda-cabecera">
						<span class="comanda-hora">Sin enviar</span>
						<span>toca “{ETIQUETA_ENVIAR}”</span>
					</header>
					<ul>
						{#each borradores as item (item.id)}
							<li>
								<!--
									Un BORRADOR todavía no fue a cocina: marcarlo entregado no
									tiene sentido y la API lo rechazaría con ITEM_NO_ENVIADO.
									Aquí el toque grande abre la edición, que es donde además
									vive "quitar".
								-->
								<FilaItem
									{item}
									ahora_ms={ahoraMs}
									{ocupado}
									mostrar_precio
									onprincipal={() => abrirEdicion(item)}
									oneditar={() => abrirEdicion(item)}
								/>
							</li>
						{/each}
					</ul>
				</article>
			{/if}
		</section>

		<!-- ============ AL MEDIO: la carta del turno ============ -->
		<section class="zona" bind:this={zonaCartaElemento} aria-label="Carta del turno">
			<p class="instruccion-agotado">Mantén presionado un producto para marcar “Se acabó” o restaurarlo.</p>
			{#if carta === null}
				<p class="vacio-carta">Elige una carta arriba para poder agregar.</p>
			{:else}
				{#each carta.categorias as categoria (categoria.codigo)}
					<section class="grupo-carta" id={`categoria-${categoria.codigo}`} aria-labelledby={`titulo-${categoria.codigo}`}>
						<h2 id={`titulo-${categoria.codigo}`}>{categoria.nombre}</h2>
						<ListaCarta
							productos={categoria.productos}
							deshabilitado={ocupado}
							agregando={codigoEnviando}
							mensaje_vacio="No hay productos en esta categoría todavía."
							onagregar={agregarProducto}
							onagotado={abrirDisponibilidad}
						/>
					</section>
				{/each}
			{/if}
		</section>

		<!-- ============ ACCIONES SECUNDARIAS ============ -->
		<section class="secundarias" aria-label="Otras acciones de la mesa">
			<Boton
				variante="fantasma"
				tamano="chico"
				deshabilitado={ocupado || !haySesion}
				ontocar={() => (mostrarComensales = true)}
			>
				{ETIQUETA_COMENSALES}
			</Boton>
			<Boton
				variante="fantasma"
				tamano="chico"
				deshabilitado={ocupado || !haySesion}
				ontocar={pidieronLaCuenta}
			>
				{ETIQUETA_POR_COBRAR}
			</Boton>
			<Boton
				variante="fantasma"
				tamano="chico"
				deshabilitado={ocupado || !haySesion}
				confirmar="Se borra todo el pedido. Toca otra vez"
				ontocar={cancelarPedido}
			>
				{ETIQUETA_CANCELAR}
			</Boton>
			<Boton
				variante="fantasma"
				tamano="chico"
				deshabilitado={ocupado || !haySesion}
				confirmar="¿La suelto sin cobrar? Toca otra vez"
				ontocar={liberarMesa}
			>
				{ETIQUETA_LIBERAR}
			</Boton>
		</section>

		<!-- ============ ABAJO: barra fija ============ -->
		<!--
			La barra dibuja ella misma los tres botones del §8.2 y ya trae la
			confirmación de un toque del §8.11 en "Cobrar y cerrar mesa". Aquí
			solo se le pasan el total y qué hacer en cada toque.
			"Cobrar" no se apaga cuando la mesa está libre: la API responde
			SESION_NO_ABIERTA con su mensaje ya redactado, y apagar el botón
			apagaría también "Agregar bebida", que es justo lo que abre la mesa.
		-->
		<!--
			`aviso` repite ahí abajo el error de la última acción. La banda de
			arriba se queda fuera de pantalla cuando el mesero está mirando la
			carta, que es justo cuando toca "Enviar a cocina": el aviso salía
			donde nadie lo veía y él se iba creyendo que el pedido se fue.
		-->
		<BarraInferior
			total_centavos={totalMostrado}
			hay_borradores={hayBorradores}
			{ocupado}
			aviso={fallo}
			onenviar={enviarACocina}
			onbebidas={verBebidas}
			oncobrar={() => void cobrar(false)}
		/>
	</div>

	<!-- ============ HOJAS Y AVISOS ============ -->
	{#if productoDisponibilidad}
		<div class="telon">
			<div class="hoja" role="dialog" aria-modal="true" aria-label="Disponibilidad del producto">
				{#if productoDisponibilidad.agotado}
					<h2>¿Ya llegó {productoDisponibilidad.nombre}?</h2>
					<p class="hoja-detalle">Volverá a estar disponible en la carta de todos los meseros.</p>
				{:else}
					<h2>¿Se acabó {productoDisponibilidad.nombre}?</h2>
					<p class="hoja-detalle">
						Se mostrará tachado hasta las {formatearHoraLima(ahoraMs + 3 * 60 * 60 * 1000)}.
					</p>
				{/if}
				<div class="hoja-botones">
					<Boton variante="secundario" ancho deshabilitado={cambiandoDisponibilidad} ontocar={() => (productoDisponibilidad = null)}>
						Cancelar
					</Boton>
					<Boton ancho deshabilitado={cambiandoDisponibilidad} ontocar={cambiarDisponibilidad}>
						{productoDisponibilidad.agotado ? 'Sí, ya llegó' : 'Sí, se acabó'}
					</Boton>
				</div>
			</div>
		</div>
	{/if}
	<!--
		La hoja solo existe mientras haya un item en edición: su prop `item` es
		un ItemDTO, no un ItemDTO|null. Si el sondeo trae una mesa en la que ese
		item ya no está (otro mesero lo quitó), `itemEnEdicion` pasa a null y la
		hoja se cierra sola en vez de quedarse mostrando un plato fantasma.
	-->
	{#if itemEnEdicion}
		<HojaEditarItem
			item={itemEnEdicion}
			guardando={guardandoItem}
			onguardar={guardarEdicion}
			oncerrar={() => (idEnEdicion = null)}
			onquitar={quitarBorrador}
			onanular={anularItem}
		/>
	{/if}

	{#if mostrarComensales}
		<div class="telon">
			<div class="hoja" role="dialog" aria-modal="true" aria-label={ETIQUETA_COMENSALES}>
				<h2>{ETIQUETA_COMENSALES}</h2>
				<p class="hoja-detalle">Es opcional. Sirve para saber después cómo se llenó el salón.</p>
				<div class="numeros">
					{#each COMENSALES_SUGERIDOS as cuantos (cuantos)}
						<button class="numero tocable" type="button" onclick={() => anotarComensales(cuantos)}>
							{cuantos}
						</button>
					{/each}
				</div>
				<div class="hoja-botones">
					<Boton variante="fantasma" ancho ontocar={() => anotarComensales(null)}>Sin anotar</Boton>
					<Boton variante="secundario" ancho ontocar={() => (mostrarComensales = false)}>
						Cerrar
					</Boton>
				</div>
			</div>
		</div>
	{/if}

	{#if preguntarBorradores}
		<div class="telon">
			<div class="hoja" role="dialog" aria-modal="true" aria-label="Hay platos sin enviar">
				<h2>Hay platos sin enviar</h2>
				<p class="hoja-detalle">
					Mándalos a cocina o quítalos antes de cobrar. Si cobras igual, se descartan.
				</p>
				<div class="hoja-botones">
					<Boton variante="secundario" ancho ontocar={() => (preguntarBorradores = false)}>
						Mejor no
					</Boton>
					<Boton variante="peligro" ancho deshabilitado={ocupado} ontocar={() => void cobrar(true)}>
						Cobrar y descartar
					</Boton>
				</div>
			</div>
		</div>
	{/if}

	{#if ventaCerrada}
		<div class="telon">
			<div class="hoja" role="status" aria-live="polite">
				<h2>Mesa {ventaCerrada.mesa_numero} cobrada</h2>
				<p class="cobrado">{formatearSoles(ventaCerrada.total_centavos)}</p>
				<p class="hoja-detalle">Quedó libre a las {ventaCerrada.hora_local}.</p>
				<a class="volver-grande tocable" href="/">Volver al salón</a>
			</div>
		</div>
	{/if}
{/if}

<style>
	.mesa {
		/* 100dvh evita el salto de la barra de direcciones de Android. */
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		gap: var(--esp-3);
		padding: var(--esp-3) var(--esp-3) 0;
	}

	/* --- Cabecera --- */
	.cabecera {
		display: flex;
		align-items: center;
		gap: var(--esp-2);
	}

	.volver {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		color: var(--color-primario);
		background-color: var(--color-superficie);
		border: 1px solid var(--color-borde);
		border-radius: var(--radio-md);
	}

	.titulo {
		flex: 1 1 auto;
		min-width: 0;
	}

	.titulo h1 {
		font-size: var(--txt-xl);
		font-weight: var(--peso-fuerte);
		line-height: 1.1;
	}

	.detalle {
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	.estado {
		flex: 0 0 auto;
		padding: var(--esp-1) var(--esp-3);
		border-radius: var(--radio-lg);
		font-size: var(--txt-sm);
		font-weight: var(--peso-medio);
		white-space: nowrap;
	}

	.estado.libre {
		color: var(--mesa-libre);
		background-color: var(--mesa-libre-fondo);
	}
	.estado.cocina {
		color: var(--mesa-en-cocina);
		background-color: var(--mesa-en-cocina-fondo);
	}
	.estado.comiendo {
		color: var(--mesa-comiendo);
		background-color: var(--mesa-comiendo-fondo);
	}
	.estado.cobrar {
		color: var(--mesa-por-cobrar);
		background-color: var(--mesa-por-cobrar-fondo);
	}

	.cinta-carta {
		display: flex;
		justify-content: flex-end;
	}

	/* --- Zonas --- */
	.zona {
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
	}

	.vacio {
		margin: 0;
		padding: var(--esp-4);
		text-align: center;
		color: var(--color-texto-suave);
		background-color: var(--color-superficie);
		border: 1px dashed var(--color-borde);
		border-radius: var(--radio-md);
	}

	.comanda {
		background-color: var(--color-superficie);
		border: 1px solid var(--color-borde);
		border-left: var(--borde-grueso) solid var(--color-borde);
		border-radius: var(--radio-md);
		overflow: hidden;
	}

	.comanda.verde {
		border-left-color: var(--edad-verde);
	}
	.comanda.ambar {
		border-left-color: var(--edad-ambar);
	}
	.comanda.rojo {
		border-left-color: var(--edad-rojo);
	}
	.comanda.borrador {
		border-style: dashed;
		border-left-color: var(--color-primario);
	}

	.comanda-cabecera {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--esp-2);
		padding: var(--esp-2) var(--esp-3);
		background-color: var(--color-superficie-2);
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	.comanda-hora {
		font-weight: var(--peso-medio);
		color: var(--color-texto);
		font-variant-numeric: tabular-nums;
	}

	.instruccion-agotado,
	.vacio-carta {
		margin: 0;
		color: var(--color-texto-suave);
		font-size: var(--txt-sm);
	}

	.grupo-carta {
		display: flex;
		flex-direction: column;
		gap: var(--esp-2);
		scroll-margin-top: var(--esp-3);
	}

	.grupo-carta h2 {
		margin: var(--esp-2) 0 0;
		font-size: var(--txt-lg);
		color: var(--color-texto);
	}

	.secundarias {
		display: flex;
		flex-wrap: wrap;
		gap: var(--esp-2);
	}

	/* --- Telon de hojas propias de esta pantalla --- */
	.telon {
		position: fixed;
		inset: 0;
		z-index: var(--z-aviso);
		display: flex;
		align-items: flex-end;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.45);
		padding: var(--esp-3);
		/* La barra de gestos de Android no puede taparle los botones a la
		   hoja: "Cobrar y descartar", "Cerrar" y "Volver al salón" quedaban
		   a 12 px del borde de abajo, justo debajo del dedo del sistema. */
		padding-bottom: calc(var(--esp-3) + env(safe-area-inset-bottom, 0px));
	}

	.hoja {
		width: 100%;
		max-width: 32rem;
		display: flex;
		flex-direction: column;
		gap: var(--esp-3);
		padding: var(--esp-4);
		background-color: var(--color-superficie);
		border-radius: var(--radio-lg);
		box-shadow: var(--sombra-2);
	}

	.hoja h2 {
		font-size: var(--txt-lg);
		font-weight: var(--peso-fuerte);
	}

	.hoja-detalle {
		font-size: var(--txt-sm);
		color: var(--color-texto-suave);
	}

	.hoja-botones {
		display: flex;
		gap: var(--esp-2);
	}

	.cobrado {
		font-size: var(--txt-2xl);
		font-weight: var(--peso-fuerte);
		color: var(--color-exito);
		font-variant-numeric: tabular-nums;
	}

	.numeros {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: var(--esp-2);
	}

	.numero {
		border: 1px solid var(--color-borde);
		border-radius: var(--radio-md);
		background-color: var(--color-superficie-2);
		font-size: var(--txt-lg);
		font-weight: var(--peso-medio);
	}

	.numero:active {
		background-color: var(--color-primario-suave);
	}

	/* --- Pantalla de mesa inexistente y vuelta al salon --- */
	.pantalla-aviso {
		min-height: 100vh;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--esp-3);
		padding: var(--esp-5);
		text-align: center;
	}

	.pantalla-aviso h1 {
		font-size: var(--txt-2xl);
		font-weight: var(--peso-fuerte);
	}

	.volver-grande {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 var(--esp-5);
		border-radius: var(--radio-md);
		background-color: var(--color-primario);
		color: var(--color-texto-inverso);
		font-weight: var(--peso-medio);
	}
</style>
