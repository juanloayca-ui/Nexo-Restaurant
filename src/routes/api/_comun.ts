// =====================================================================
// src/routes/api/_comun.ts
//
// La capa de transporte de la API. No es una ruta.
//
// REPARTO DE RESPONSABILIDADES (importante, para no duplicar validaciones):
//
//   Este archivo valida lo que es propio del TRANSPORTE:
//     - que el parámetro de la URL sea un número y no 'abc' ni '../../etc';
//     - que el cuerpo sea un objeto JSON y no un arreglo, un número suelto
//       o 40 KB de basura;
//     - que cada campo tenga el TIPO correcto antes de entrar al sistema.
//
//   src/lib/servidor/consultas.ts valida las REGLAS DE NEGOCIO: rangos,
//   existencia de la mesa, cantidad de 1 a 99, comensales de 1 a 30, si el
//   plato está en la carta, si la sesión está abierta... y lanza ErrorNegocio
//   con el código del contrato y el mensaje ya redactado.
//
// La frontera está donde tiene que estar: un `cantidad: "3"` que viene de un
// cliente roto se corta aquí por TIPO; un `cantidad: 250` se corta allá por
// RANGO, con el mensaje que el mesero va a leer. Ningún mensaje de error se
// escribe dos veces, así que no pueden divergir.
//
// Nada de lo que llega del navegador se toca sin pasar por aquí.
// =====================================================================

import { obtenerDB, primeraFila } from '$lib/servidor/db';
import { SQL_ITEM_CON_SESION, SQL_RECALCULAR_COMANDA } from '$lib/servidor/consultas';
import type { FilaItemConSesion, FilaSesion } from '$lib/servidor/consultas';
import { CANTIDAD_MAXIMA } from '$lib/constantes';
import type { CartaId } from '$lib/tipos';
import { desdeError, falla } from '$lib/servidor/respuesta';

export { creado } from '$lib/servidor/respuesta';

/** El salón tiene 11 mesas fijas (§1.2). */
const MESA_MINIMA = 1;
const MESA_MAXIMA = 11;

/** Tope defensivo del cuerpo: ningún pedido legítimo pesa tanto. */
const CUERPO_MAXIMO_CARACTERES = 8192;

/** Atajo para no repetir el tipo global de D1 en cada firma. */
export type Base = D1Database;

// ---------------------------------------------------------------------
// ENVOLTORIO DE HANDLER
// ---------------------------------------------------------------------

/**
 * Envuelve el trabajo de un endpoint.
 *
 * - Calcula `ahora` UNA sola vez por petición (§1.6) y lo pasa a todo:
 *   a las consultas, a los DTO y al `ahora_ms` del sobre. Si cada capa
 *   llamara a Date.now() por su cuenta, una misma respuesta podría decir
 *   que un plato lleva 12 minutos y a la vez que son las 13:05:59.
 *   `Date.now()` está permitido: da epoch UTC y no toca calendario local
 *   (§0.3). Todo lo que sea día u hora de Lima pasa por Intl, no por aquí.
 * - obtenerDB() lanza ErrorNegocio si falta el binding D1, así que un
 *   despliegue mal configurado responde JSON en español y no una página
 *   de error de SvelteKit en inglés.
 * - Toda excepción termina en desdeError(): los ErrorNegocio salen con su
 *   código del contrato; el resto, como ERROR_INTERNO.
 */
export async function manejar(
	platform: Readonly<App.Platform> | undefined,
	trabajo: (db: Base, ahora: number) => Promise<Response>
): Promise<Response> {
	const ahora = Date.now();
	try {
		return await trabajo(obtenerDB(platform), ahora);
	} catch (error) {
		return desdeError(error, ahora);
	}
}

// ---------------------------------------------------------------------
// PARÁMETROS DE RUTA
// ---------------------------------------------------------------------

/**
 * '3' -> 3. Devuelve null si no es una mesa real del salón.
 * Se comprueba con una expresión regular antes de convertir: Number(' 3 ')
 * y Number('3e0') también dan 3, y ninguno de los dos debería llegar hasta
 * una consulta.
 */
export function numeroDeMesa(crudo: string | undefined): number | null {
	if (typeof crudo !== 'string' || !/^\d{1,2}$/.test(crudo)) return null;
	const numero = Number(crudo);
	return numero >= MESA_MINIMA && numero <= MESA_MAXIMA ? numero : null;
}

/** '501' -> 501. Devuelve null si no es un id entero, positivo y seguro. */
export function idDeItem(crudo: string | undefined): number | null {
	if (typeof crudo !== 'string' || !/^\d{1,15}$/.test(crudo)) return null;
	const id = Number(crudo);
	return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Mismo dato que idDeItem(). Nombre con el que lo llaman las rutas de item. */
export const idDeRuta = idDeItem;

// ---------------------------------------------------------------------
// CUERPO DE LA PETICIÓN
// ---------------------------------------------------------------------

export type Cuerpo = Record<string, unknown>;

/**
 * Lee el cuerpo como objeto JSON.
 *
 * Devuelve `{}` si viene vacío —varios endpoints se llaman con `{}` y un
 * `fetch` sin body es equivalente— y `null` si no es un objeto JSON válido.
 * Un arreglo, un número suelto o texto corrupto se rechazan con
 * CUERPO_INVALIDO; nunca revientan el handler.
 */
export async function leerCuerpo(peticion: Request): Promise<Cuerpo | null> {
	let texto: string;
	try {
		texto = await peticion.text();
	} catch {
		return null;
	}
	if (texto.length > CUERPO_MAXIMO_CARACTERES) return null;
	if (texto.trim() === '') return {};

	let valor: unknown;
	try {
		valor = JSON.parse(texto);
	} catch {
		return null;
	}
	if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return null;
	return valor as Cuerpo;
}

// ---------------------------------------------------------------------
// TIPOS DE LOS CAMPOS DEL CUERPO
// ---------------------------------------------------------------------

/** Marca de "este valor no sirve", distinta del `null` que sí es válido. */
export const INVALIDO = Symbol('valor invalido');

/** Booleano estricto: 'true', 1 y '' no cuentan como sí. */
export function esBooleano(valor: unknown): valor is boolean {
	return typeof valor === 'boolean';
}

/**
 * Comensales tal como pueden venir en el cuerpo: ausente, `null` para borrar
 * el dato, o un número. El RANGO (1 a 30) lo valida consultas.ts, que es
 * quien tiene el mensaje para el mesero; aquí solo se filtra el tipo, para
 * que un `"cuatro"` no llegue nunca a la base.
 */
export function comensalesDelCuerpo(
	valor: unknown
): number | null | undefined | typeof INVALIDO {
	if (valor === undefined) return undefined;
	if (valor === null) return null;
	if (typeof valor === 'number') return valor;
	return INVALIDO;
}

/**
 * La descripción del plato puede venir ausente, `null` o texto.
 * Se rechaza cualquier otro tipo en vez de convertirlo a '' en silencio:
 * perder la descripción de un plato sin avisar es peor que devolver un
 * error, porque el mesero cree que el "sin ají" quedó anotado y no quedó.
 */
export function notaAceptable(valor: unknown): boolean {
	return valor === undefined || valor === null || typeof valor === 'string';
}

// ---------------------------------------------------------------------
// VALIDADORES DE CAMPO
// ---------------------------------------------------------------------
//
// Devuelven el valor ya limpio, o `null` (o INVALIDO, donde `null` es un
// valor legítimo) si no sirve. El endpoint traduce ese null al error del
// contrato que le toca; aquí no se arma ninguna respuesta.
// ---------------------------------------------------------------------

/** Tope de la descripción del plato (§3.3). */
const LARGO_MAXIMO_NOTA = 120;

/** Comensales que caben en una mesa del local (§3.11). */
const COMENSALES_MINIMO = 1;
const COMENSALES_MAXIMO = 30;

const CARTAS_VALIDAS: readonly CartaId[] = ['TARDE', 'NOCHE', 'DOMINGOS'];

/**
 * Cantidad de un renglón: entero de 1 a CANTIDAD_MAXIMA (99).
 * El tope no es capricho: la columna tiene un CHECK y un 250 reventaría la
 * escritura con un 500 en plena hora punta.
 */
export function validarCantidad(valor: unknown): number | null {
	if (typeof valor !== 'number' || !Number.isInteger(valor)) return null;
	return valor >= 1 && valor <= CANTIDAD_MAXIMA ? valor : null;
}

/** 'TARDE' | 'NOCHE' | 'DOMINGOS', o null si es cualquier otra cosa. */
export function validarCartaId(valor: unknown): CartaId | null {
	if (typeof valor !== 'string') return null;
	return CARTAS_VALIDAS.includes(valor as CartaId) ? (valor as CartaId) : null;
}

/** Código de producto: texto no vacío. El servidor lo busca luego en la carta. */
export function validarCodigo(valor: unknown): string | null {
	if (typeof valor !== 'string') return null;
	const limpio = valor.trim();
	return limpio === '' ? null : limpio;
}

/** Booleano estricto: 'true', 1 y '' no cuentan como sí. null = no sirve. */
export function validarBooleano(valor: unknown): boolean | null {
	return typeof valor === 'boolean' ? valor : null;
}

/**
 * Comensales: ausente, `null` para borrar el dato, o un entero de 1 a 30.
 * `null` es un valor válido, así que lo inválido se marca con INVALIDO y no
 * con null: si no, borrar el dato y equivocarse escribiéndolo darían lo mismo.
 */
export function validarComensales(
	valor: unknown
): number | null | undefined | typeof INVALIDO {
	if (valor === undefined) return undefined;
	if (valor === null) return null;
	if (typeof valor !== 'number' || !Number.isInteger(valor)) return INVALIDO;
	return valor >= COMENSALES_MINIMO && valor <= COMENSALES_MAXIMO ? valor : INVALIDO;
}

/**
 * Descripción del plato, lista para guardar: espacios normalizados y
 * recortada a 120 caracteres (§3.3). Ausente o `null` valen como ''.
 * Devuelve null solo si vino con un tipo que no es texto — perder un
 * "sin ají" en silencio es peor que devolver un error, porque el mesero
 * cree que quedó anotado y no quedó.
 */
export function limpiarNota(valor: unknown): string | null {
	if (valor === undefined || valor === null) return '';
	if (typeof valor !== 'string') return null;
	return valor.trim().replace(/\s+/g, ' ').slice(0, LARGO_MAXIMO_NOTA);
}

// ---------------------------------------------------------------------
// LECTURAS QUE NECESITAN LOS ENDPOINTS ANTES DE ESCRIBIR
// ---------------------------------------------------------------------

/**
 * El item con su número de mesa y el estado de su sesión ya resueltos, o
 * null si no existe. Es la lectura previa de todo endpoint que toca un
 * item: con ella se decide si está en BORRADOR, si está anulado y si la
 * mesa ya se cobró, antes de escribir nada.
 */
export async function filaDeItem(db: Base, itemId: number): Promise<FilaItemConSesion | null> {
	if (!Number.isInteger(itemId)) return null;
	return primeraFila<FilaItemConSesion>(db.prepare(SQL_ITEM_CON_SESION).bind(itemId));
}

/** La sesión abierta de una mesa, o null si la mesa está libre. */
export async function sesionAbiertaDeMesa(
	db: Base,
	mesaNumero: number
): Promise<FilaSesion | null> {
	return primeraFila<FilaSesion>(
		db.prepare(`SELECT * FROM sesiones_mesa WHERE mesa_numero = ?1 AND cerrada_en IS NULL`).bind(
			mesaNumero
		)
	);
}

/**
 * Sentencia de recálculo de `comandas.completada_en` (§1.3).
 *
 * Devuelve la sentencia SIN ejecutarla, a propósito: va OBLIGATORIAMENTE
 * dentro del mismo `db.batch()` que el cambio de estado que la motiva. Si se
 * ejecutara suelta, entre el cambio y el recálculo habría un instante en que
 * la tele muestra una tarjeta que ya no existe —o esconde una que sí.
 */
export function recalcularCompletada(
	db: Base,
	comandaId: number,
	ahoraMs: number
): D1PreparedStatement {
	return db.prepare(SQL_RECALCULAR_COMANDA).bind(ahoraMs, comandaId);
}

// ---------------------------------------------------------------------
// ERRORES FRECUENTES, YA REDACTADOS
// ---------------------------------------------------------------------
//
// Cada mensaje se escribe UNA vez. Si el mismo caso se redactara en cada
// endpoint, el mesero leería dos frases distintas para el mismo problema.
//
// Todos reciben `ahoraMs`: el sobre lleva SIEMPRE el reloj del servidor,
// también en los errores, y tiene que ser el MISMO instante que calculó el
// handler al empezar (§1.6). Por eso se pasa y no se toma de un Date.now()
// de aquí adentro.
// ---------------------------------------------------------------------

/** El cuerpo no era un objeto JSON legible. */
export const errorCuerpoIlegible = (ahoraMs: number): Response =>
	falla('CUERPO_INVALIDO', 'No entendí lo que mandó el celular. Vuelve a intentar.', ahoraMs);

/** Falta un campo o vino con el tipo equivocado. El mensaje lo pone quien llama. */
export const errorCuerpo = (mensaje: string, ahoraMs: number): Response =>
	falla('CUERPO_INVALIDO', mensaje, ahoraMs);

export const errorCantidad = (ahoraMs: number): Response =>
	falla('CANTIDAD_INVALIDA', `La cantidad va de 1 a ${CANTIDAD_MAXIMA}.`, ahoraMs);

export const errorComensales = (ahoraMs: number): Response =>
	falla(
		'CUERPO_INVALIDO',
		`¿Cuántos comen? Anota un número del ${COMENSALES_MINIMO} al ${COMENSALES_MAXIMO}.`,
		ahoraMs
	);

export const errorMesaNoExiste = (ahoraMs: number): Response =>
	falla('MESA_NO_EXISTE', 'Esa mesa no existe. Son de la 1 a la 11.', ahoraMs);

export const errorItemNoExiste = (ahoraMs: number): Response =>
	falla('ITEM_NO_EXISTE', 'Ese plato ya no está en la mesa.', ahoraMs);

export const errorSesionNoAbierta = (ahoraMs: number): Response =>
	falla('SESION_NO_ABIERTA', 'Esa mesa está libre. No hay nada abierto ahí.', ahoraMs);

/** La mesa ya se cobró: su sesión está cerrada y no se puede tocar más. */
export const errorSesionYaCobrada = (ahoraMs: number): Response =>
	falla('SESION_NO_ABIERTA', 'Esa mesa ya se cobró. No se puede tocar.', ahoraMs);

export const errorInterno = (ahoraMs: number): Response =>
	falla('ERROR_INTERNO', 'Algo se cayó en el servidor. Vuelve a intentar en un ratito.', ahoraMs);
