// =====================================================================
// src/lib/servidor/respuesta.ts
//
// EL SOBRE DE RESPUESTA de toda la API (CONTRATO §2, §3 y §6).
// Esta es la ubicación canónica y ÚNICA que fija el mapa de archivos del §6:
// todas las rutas importan directamente de aquí. No crees re-exportaciones
// intermedias en `src/routes/api/`: existieron y solo servían para que
// hubiera dos caminos hacia el mismo módulo.
//
// Aquí se arma, y en ningún otro sitio:
//   { ok: true,  ahora_ms, datos }     -> RespuestaOk<T>
//   { ok: false, ahora_ms, error }     -> RespuestaError
//
// `ahora_ms` es SIEMPRE el reloj del servidor y viaja en todas las
// respuestas, también en las de error. El navegador nunca usa su propio
// reloj para calcular minutos: la smart TV de la cocina puede tener la hora
// mal y las tarjetas saldrían con la antigüedad equivocada. El navegador
// guarda el desfase contra este valor y con eso interpola (§7.2).
//
// POR QUÉ `ahoraMs` ES UN PARÁMETRO OBLIGATORIO Y NO UN Date.now() DE AQUÍ:
// el §1.6 manda calcular `ahora` UNA sola vez por petición. Ese mismo
// instante es el que usaron los DTO para calcular sus minutos, así que
// tiene que ser también el que viaje en el sobre; si el sobre pusiera un
// Date.now() nuevo, los minutos de la respuesta y el reloj contra el que el
// navegador los mide vendrían de instantes distintos. Tampoco se guarda en
// una variable de módulo: en un isolate de Cloudflare conviven varias
// peticiones y la de al lado pisaría el reloj de esta en cada `await`.
// =====================================================================

import { ESTADO_HTTP, esErrorNegocio } from './db';
import type { CodigoError, RespuestaError, RespuestaOk } from '../tipos';

/**
 * Cabeceras obligatorias de §3.
 * `no-store` en TODA respuesta: no hay ni una sola que se pueda reutilizar.
 * El estado del salón cambia cada pocos segundos y una respuesta cacheada
 * significa un mesero mirando una mesa que ya se cobró.
 */
function cabeceras(extra?: Record<string, string>): Headers {
	const h = new Headers({
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store'
	});
	if (extra) {
		for (const [clave, valor] of Object.entries(extra)) h.set(clave, valor);
	}
	return h;
}

function sobre(cuerpo: unknown, estado: number, extra?: Record<string, string>): Response {
	return new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras(extra) });
}

/**
 * Respuesta correcta. `estado` es 200 salvo en la creación de un item, que
 * responde 201 (§3) — para eso está `creado()`.
 */
export function ok<T>(datos: T, ahoraMs: number, estado = 200): Response {
	const cuerpo: RespuestaOk<T> = { ok: true, ahora_ms: ahoraMs, datos };
	return sobre(cuerpo, estado);
}

/**
 * Respuesta de error. El código HTTP no se elige a mano en cada endpoint:
 * sale de ESTADO_HTTP, que es la tabla del §2. Así no puede pasar que el
 * mismo CodigoError salga como 409 en un archivo y como 400 en otro.
 *
 * `mensaje` ya viene redactado en español peruano y listo para mostrarle al
 * mesero: la interfaz lo pinta tal cual, sin traducir ni interpretar códigos.
 */
export function falla(codigo: CodigoError, mensaje: string, ahoraMs: number): Response {
	const cuerpo: RespuestaError = { ok: false, ahora_ms: ahoraMs, error: { codigo, mensaje } };
	return sobre(cuerpo, ESTADO_HTTP[codigo]);
}

/**
 * Vuelve 201 una respuesta correcta. Solo la creación de un item responde
 * 201 (§3.3); el resto de POST/PATCH/DELETE responden 200.
 */
export function creado(respuesta: Response): Response {
	return new Response(respuesta.body, { status: 201, headers: respuesta.headers });
}

/**
 * Convierte cualquier excepción en una respuesta JSON.
 *
 * - ErrorNegocio (la mesa está libre, el plato ya se sirvió, se acabó el
 *   cuy...) es un desenlace PREVISTO: sale con su código del contrato y su
 *   mensaje, sin ensuciar el registro.
 * - Cualquier otra cosa es una falla de verdad: se registra en el servidor
 *   con su detalle y al mesero le llega un mensaje corto en español.
 *   Nunca un stack trace, nunca una página de error de SvelteKit en inglés.
 */
export function desdeError(error: unknown, ahoraMs: number): Response {
	if (esErrorNegocio(error)) {
		return falla(error.codigo, error.message, ahoraMs);
	}
	console.error('Error inesperado en la API de Sabores Andinos:', error);
	return falla(
		'ERROR_INTERNO',
		'Algo se cayó en el servidor. Vuelve a intentar en un ratito.',
		ahoraMs
	);
}

/**
 * Endurece el cacheo para /api/cocina, que la tele pide cada 3 segundos
 * durante horas. `ok()` ya manda `no-store`; esto agrega las variantes que
 * entienden las cachés intermedias —el proxy del local, la caché de la CDN,
 * el navegador viejo de la smart TV— porque una respuesta de cocina servida
 * de caché es la cocina viendo pedidos que ya no existen, o peor, sin ver
 * los que acaban de entrar. Y nadie se enteraría: la pantalla se vería bien.
 */
export function reforzarNoCache(respuesta: Response): Response {
	const h = new Headers(respuesta.headers);
	h.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
	h.set('CDN-Cache-Control', 'no-store');
	h.set('Cloudflare-CDN-Cache-Control', 'no-store');
	h.set('Pragma', 'no-cache');
	h.set('Expires', '0');
	return new Response(respuesta.body, { status: respuesta.status, headers: h });
}
