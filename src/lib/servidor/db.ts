// =====================================================================
// src/lib/servidor/db.ts — Acceso al binding D1 y helpers de consulta.
//
// SOLO se importa desde +server.ts / +page.server.ts. Nunca desde un
// componente .svelte: aquí adentro vive la base de datos.
//
// Reglas que este archivo hace cumplir:
//  - Toda consulta va PARAMETRIZADA. En ninguna función se concatena un
//    valor dentro del SQL.
//  - Toda operación de varias sentencias va en db.batch(), que en D1 es
//    atómico. Prohibido encadenar awaits sueltos para una misma
//    operación lógica (D1 no tiene transacciones interactivas).
//  - Los errores de negocio se lanzan como ErrorNegocio, con su código
//    del contrato y su mensaje ya redactado en español peruano.
// =====================================================================

import type { CodigoError } from '../tipos';

/**
 * Código HTTP que le toca a cada código de error, tal como los declara
 * el CONTRATO §2. Lo usa la capa de rutas para armar la respuesta.
 */
export const ESTADO_HTTP: Record<CodigoError, number> = {
	CUERPO_INVALIDO: 400,
	CANTIDAD_INVALIDA: 400,
	CARTA_INVALIDA: 400,
	MESA_NO_EXISTE: 404,
	ITEM_NO_EXISTE: 404,
	COMANDA_NO_EXISTE: 404,
	SESION_NO_ABIERTA: 409,
	ITEM_YA_ENVIADO: 409,
	ITEM_NO_ENVIADO: 409,
	ITEM_ANULADO: 409,
	ITEM_YA_ENTREGADO: 409,
	SIN_BORRADORES: 409,
	HAY_BORRADORES: 409,
	MESA_CON_CONSUMO: 409,
	PRODUCTO_NO_EN_CARTA: 409,
	PRODUCTO_YA_EXISTE: 409,
	CATEGORIA_NO_EXISTE: 404,
	CATEGORIA_YA_EXISTE: 409,
	CATEGORIA_PROTEGIDA: 409,
	CATEGORIA_CON_PRODUCTOS: 409,
	ERROR_INTERNO: 500
};

/**
 * Error esperado del negocio (la mesa está libre, el plato ya se sirvió...).
 * NO es una falla del sistema: trae su código del contrato, su estado HTTP
 * y un mensaje listo para mostrarle al mesero sin traducir nada.
 */
export class ErrorNegocio extends Error {
	readonly codigo: CodigoError;
	readonly estado: number;

	constructor(codigo: CodigoError, mensaje: string) {
		super(mensaje);
		this.name = 'ErrorNegocio';
		this.codigo = codigo;
		this.estado = ESTADO_HTTP[codigo];
		// Necesario cuando TypeScript compila hacia abajo (target es2018):
		// sin esto, instanceof ErrorNegocio devuelve false.
		Object.setPrototypeOf(this, ErrorNegocio.prototype);
	}
}

/** ¿Es un error de negocio previsto, o se rompió algo de verdad? */
export function esErrorNegocio(e: unknown): e is ErrorNegocio {
	return e instanceof ErrorNegocio;
}

/**
 * Saca el binding D1 de platform. En desarrollo sin wrangler, o si alguien
 * olvidó pegar el database_id en wrangler.toml, platform.env.DB no existe:
 * mejor un mensaje claro que un "cannot read property of undefined".
 */
export function obtenerDB(platform: Readonly<App.Platform> | undefined): D1Database {
	const db = platform?.env?.DB;
	if (!db) {
		throw new ErrorNegocio(
			'ERROR_INTERNO',
			'No hay conexión con la base de datos. Avísale a Juan: falta configurar la base de Cloudflare.'
		);
	}
	return db;
}

/** Saca el bucket R2 donde viven las fotos de los platos. */
export function obtenerFotos(platform: Readonly<App.Platform> | undefined): R2Bucket {
	const fotos = platform?.env?.FOTOS;
	if (!fotos) {
		throw new ErrorNegocio(
			'ERROR_INTERNO',
			'No hay conexión con las fotos. Avísale a Juan: falta configurar el almacén de Cloudflare.'
		);
	}
	return fotos;
}

/** Primera fila de una consulta, o null si no hay ninguna. */
export async function primeraFila<T>(sentencia: D1PreparedStatement): Promise<T | null> {
	return (await sentencia.first<T>()) as T | null;
}

/** Todas las filas de una consulta, ya desempaquetadas. */
export async function todasLasFilas<T>(sentencia: D1PreparedStatement): Promise<T[]> {
	const r = await sentencia.all<Record<string, unknown>>();
	return (r.results ?? []) as unknown as T[];
}

/**
 * Ejecuta varias sentencias como una sola operación atómica.
 * Este es el ÚNICO camino permitido para escribir más de una tabla:
 * si a mitad de camino falla algo, no queda medio pedido en la base.
 */
export async function lote(db: D1Database, sentencias: D1PreparedStatement[]): Promise<void> {
	if (sentencias.length === 0) return;
	await db.batch(sentencias);
}

/**
 * Corre varias LECTURAS en un solo viaje a la base y devuelve las filas de
 * cada una. Sirve para armar la pantalla de mesa sin cuatro idas y vueltas.
 */
export async function loteDeLecturas(
	db: D1Database,
	sentencias: D1PreparedStatement[]
): Promise<Record<string, unknown>[][]> {
	const resultados = await db.batch<Record<string, unknown>>(sentencias);
	return resultados.map((r) => r.results ?? []);
}
