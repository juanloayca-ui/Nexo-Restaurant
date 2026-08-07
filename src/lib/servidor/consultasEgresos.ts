// Consultas exclusivas del módulo de egresos. No importa ni comparte SQL
// con el dashboard de ventas.

import { aCodigoGasto, claveNombreGasto, EMOJIS_GASTO, ordenarProductosGasto, textoLimpio } from '$lib/egresos';
import type {
	CuerpoCrearGasto,
	CuerpoProductoGasto,
	DatosGastoCreado,
	DatosInicioGastos,
	DatosPanelGastos,
	EstadisticasGastos,
	FiltrosGastos,
	GastoDTO,
	ProductoGastoDTO,
	TipoGasto
} from '$lib/tiposEgresos';
import { partesLima } from '$lib/turno';
import { ErrorNegocio, primeraFila, todasLasFilas } from './db';

interface FilaProductoGasto {
	codigo: string;
	nombre: string;
	emoji: string;
	categoria: string;
	unidad: string;
	tipo_gasto: TipoGasto;
	activo: number;
	orden: number;
	creado_en: number;
	actualizado_en: number;
}

interface FilaGasto extends GastoDTO {}

const SQL_PRODUCTOS = `
SELECT * FROM productos_gasto
WHERE (?1 = 1 OR activo = 1)
ORDER BY orden ASC, nombre COLLATE NOCASE ASC`;

const SQL_PRODUCTO = `SELECT * FROM productos_gasto WHERE codigo = ?1`;

const SQL_TRABAJADORES = `
SELECT trabajador
FROM gastos
GROUP BY trabajador
ORDER BY MAX(creado_en) DESC, trabajador COLLATE NOCASE ASC`;

const SQL_INSERTAR_GASTO = `
INSERT INTO gastos
  (codigo_producto, nombre, categoria, cantidad, unidad, tipo_gasto, monto_centavos,
   trabajador, observacion, creado_en, fecha_local, hora_local, jornada_local)
SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13
WHERE NOT EXISTS (
  SELECT 1 FROM gastos
  WHERE trabajador = ?8
    AND monto_centavos = ?7
    AND creado_en >= ?14
    AND (
      (?1 IS NOT NULL AND codigo_producto = ?1) OR
      (?1 IS NULL AND codigo_producto IS NULL AND nombre = ?2 COLLATE NOCASE)
    )
)
RETURNING *`;

const SQL_GASTO_DUPLICADO = `
SELECT * FROM gastos
WHERE trabajador = ?1
  AND monto_centavos = ?2
  AND creado_en >= ?3
  AND (
    (?4 IS NOT NULL AND codigo_producto = ?4) OR
    (?4 IS NULL AND codigo_producto IS NULL AND nombre = ?5 COLLATE NOCASE)
  )
ORDER BY creado_en DESC, id DESC
LIMIT 1`;

const SQL_GASTOS_PANEL = `
SELECT * FROM gastos
WHERE jornada_local BETWEEN ?1 AND ?2
ORDER BY creado_en DESC, id DESC`;

function aProducto(fila: FilaProductoGasto): ProductoGastoDTO {
	return {
		codigo: fila.codigo,
		nombre: fila.nombre,
		emoji: fila.emoji,
		categoria: fila.categoria,
		unidad: fila.unidad,
		tipo_gasto: fila.tipo_gasto,
		activo: fila.activo === 1,
		orden: fila.orden
	};
}

function aGasto(fila: FilaGasto): GastoDTO {
	return {
		id: fila.id,
		codigo_producto: fila.codigo_producto,
		nombre: fila.nombre,
		categoria: fila.categoria,
		cantidad: fila.cantidad,
		unidad: fila.unidad,
		tipo_gasto: fila.tipo_gasto,
		monto_centavos: fila.monto_centavos,
		trabajador: fila.trabajador,
		observacion: fila.observacion,
		creado_en: fila.creado_en,
		fecha_local: fila.fecha_local,
		hora_local: fila.hora_local,
		jornada_local: fila.jornada_local
	};
}

export async function leerProductosGasto(
	db: D1Database,
	incluirInactivos: boolean
): Promise<ProductoGastoDTO[]> {
	const filas = await todasLasFilas<FilaProductoGasto>(
		db.prepare(SQL_PRODUCTOS).bind(incluirInactivos ? 1 : 0)
	);
	return ordenarProductosGasto(filas.map(aProducto));
}

export async function leerTrabajadoresGasto(db: D1Database): Promise<string[]> {
	const filas = await todasLasFilas<{ trabajador: string }>(db.prepare(SQL_TRABAJADORES));
	return filas.map((fila) => fila.trabajador);
}

export async function leerInicioGastos(db: D1Database, ahoraMs: number): Promise<DatosInicioGastos> {
	const [productos, trabajadores] = await Promise.all([
		leerProductosGasto(db, false),
		leerTrabajadoresGasto(db)
	]);
	return { productos, trabajadores, hora_local: partesLima(ahoraMs).hora_local };
}

function validarProducto(entrada: CuerpoProductoGasto): CuerpoProductoGasto {
	const nombre = textoLimpio(entrada.nombre, 80);
	const categoria = textoLimpio(entrada.categoria, 40);
	const unidad = textoLimpio(entrada.unidad, 30);
	if (!nombre || !categoria || !unidad) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Completa nombre, categoría y unidad.');
	}
	if (!EMOJIS_GASTO.includes(entrada.emoji as (typeof EMOJIS_GASTO)[number])) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Elige uno de los emojis de la lista.');
	}
	if (entrada.tipo_gasto !== 'FIJO' && entrada.tipo_gasto !== 'VARIABLE') {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Elige si el gasto es fijo o variable.');
	}
	return { nombre, emoji: entrada.emoji, categoria, unidad, tipo_gasto: entrada.tipo_gasto, activo: entrada.activo };
}

async function comprobarNombreUnico(
	db: D1Database,
	nombre: string,
	ignorarCodigo: string | null
): Promise<void> {
	const productos = await leerProductosGasto(db, true);
	const clave = claveNombreGasto(nombre);
	if (productos.some((p) => p.codigo !== ignorarCodigo && claveNombreGasto(p.nombre) === clave)) {
		throw new ErrorNegocio('PRODUCTO_YA_EXISTE', 'Ya existe un producto con ese nombre.');
	}
}

async function codigoDisponible(db: D1Database, nombre: string): Promise<string> {
	const base = aCodigoGasto(nombre);
	for (let numero = 1; numero <= 99; numero += 1) {
		const codigo = numero === 1 ? base : `${base}-${numero}`;
		const existente = await primeraFila<FilaProductoGasto>(db.prepare(SQL_PRODUCTO).bind(codigo));
		if (!existente) return codigo;
	}
	throw new ErrorNegocio('PRODUCTO_YA_EXISTE', 'No pude crear un código único para ese producto.');
}

export async function crearProductoGasto(
	db: D1Database,
	entrada: CuerpoProductoGasto,
	ahoraMs: number
): Promise<ProductoGastoDTO> {
	const limpio = validarProducto({ ...entrada, activo: true });
	await comprobarNombreUnico(db, limpio.nombre, null);
	const codigo = await codigoDisponible(db, limpio.nombre);
	const orden = await primeraFila<{ siguiente: number }>(
		db.prepare(`SELECT COALESCE(MAX(orden),0) + 1 AS siguiente FROM productos_gasto`)
	);
	const fila = await primeraFila<FilaProductoGasto>(
		db.prepare(`
      INSERT INTO productos_gasto
        (codigo, nombre, emoji, categoria, unidad, tipo_gasto, activo, orden, creado_en, actualizado_en)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8, ?8)
      RETURNING *`)
			.bind(codigo, limpio.nombre, limpio.emoji, limpio.categoria, limpio.unidad, limpio.tipo_gasto, orden?.siguiente ?? 1, ahoraMs)
	);
	if (!fila) throw new ErrorNegocio('ERROR_INTERNO', 'No pude guardar el producto.');
	return aProducto(fila);
}

export async function actualizarProductoGasto(
	db: D1Database,
	codigo: string,
	entrada: CuerpoProductoGasto,
	ahoraMs: number
): Promise<ProductoGastoDTO> {
	const actual = await primeraFila<FilaProductoGasto>(db.prepare(SQL_PRODUCTO).bind(codigo));
	if (!actual) throw new ErrorNegocio('ITEM_NO_EXISTE', 'Ese producto ya no existe.');
	const limpio = validarProducto(entrada);
	await comprobarNombreUnico(db, limpio.nombre, codigo);
	const fila = await primeraFila<FilaProductoGasto>(
		db.prepare(`
      UPDATE productos_gasto
      SET nombre = ?1, emoji = ?2, categoria = ?3, unidad = ?4,
          tipo_gasto = ?5, activo = ?6, actualizado_en = ?7
      WHERE codigo = ?8
      RETURNING *`)
			.bind(limpio.nombre, limpio.emoji, limpio.categoria, limpio.unidad, limpio.tipo_gasto, limpio.activo ? 1 : 0, ahoraMs, codigo)
	);
	if (!fila) throw new ErrorNegocio('ITEM_NO_EXISTE', 'Ese producto ya no existe.');
	return aProducto(fila);
}

export async function cambiarActivoProductoGasto(
	db: D1Database,
	codigo: string,
	activo: boolean,
	ahoraMs: number
): Promise<ProductoGastoDTO> {
	const fila = await primeraFila<FilaProductoGasto>(
		db.prepare(`
      UPDATE productos_gasto SET activo = ?1, actualizado_en = ?2
      WHERE codigo = ?3 RETURNING *`)
			.bind(activo ? 1 : 0, ahoraMs, codigo)
	);
	if (!fila) throw new ErrorNegocio('ITEM_NO_EXISTE', 'Ese producto ya no existe.');
	return aProducto(fila);
}

export async function eliminarProductoGasto(db: D1Database, codigo: string): Promise<string> {
	const fila = await primeraFila<{ codigo: string }>(
		db.prepare(`DELETE FROM productos_gasto WHERE codigo = ?1 RETURNING codigo`).bind(codigo)
	);
	if (!fila) throw new ErrorNegocio('ITEM_NO_EXISTE', 'Ese producto ya no existe.');
	return fila.codigo;
}

export async function crearGasto(
	db: D1Database,
	entrada: CuerpoCrearGasto,
	ahoraMs: number
): Promise<DatosGastoCreado> {
	const trabajador = textoLimpio(entrada.trabajador, 60);
	const observacion = textoLimpio(entrada.observacion ?? '', 200);
	const unidadPedida = textoLimpio(entrada.unidad ?? '', 30);
	if (!trabajador) throw new ErrorNegocio('CUERPO_INVALIDO', 'Elige quién está registrando el gasto.');
	if (!Number.isFinite(entrada.cantidad) || entrada.cantidad <= 0 || entrada.cantidad > 100_000) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Escribe una cantidad válida.');
	}
	if (!Number.isInteger(entrada.monto_centavos) || entrada.monto_centavos <= 0 || entrada.monto_centavos > 100_000_000) {
		throw new ErrorNegocio('CUERPO_INVALIDO', 'Escribe cuánto se pagó.');
	}

	let codigoProducto: string | null = entrada.codigo_producto;
	let nombre: string;
	let categoria: string;
	let unidad: string;
	let tipoGasto: TipoGasto;

	if (codigoProducto === null || codigoProducto === 'otros') {
		codigoProducto = null;
		nombre = textoLimpio(entrada.nombre_otro ?? '', 80);
		categoria = 'Otros';
		unidad = unidadPedida || 'Unidad';
		tipoGasto = 'VARIABLE';
		if (!nombre) throw new ErrorNegocio('CUERPO_INVALIDO', 'Escribe qué se compró.');
	} else {
		const producto = await primeraFila<FilaProductoGasto>(db.prepare(SQL_PRODUCTO).bind(codigoProducto));
		if (!producto || producto.activo !== 1) {
			throw new ErrorNegocio('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no está disponible.');
		}
		nombre = producto.nombre;
		categoria = producto.categoria;
		unidad = unidadPedida || producto.unidad;
		tipoGasto = producto.tipo_gasto;
	}

	const lima = partesLima(ahoraMs);
	const desdeDuplicado = ahoraMs - 30_000;
	const fila = await primeraFila<FilaGasto>(
		db.prepare(SQL_INSERTAR_GASTO).bind(
			codigoProducto, nombre, categoria, entrada.cantidad, unidad, tipoGasto,
			entrada.monto_centavos, trabajador, observacion, ahoraMs,
			lima.fecha_local, lima.hora_local, lima.jornada_local, desdeDuplicado
		)
	);
	if (fila) return { gasto: aGasto(fila), duplicado: false };

	const duplicado = await primeraFila<FilaGasto>(
		db.prepare(SQL_GASTO_DUPLICADO).bind(
			trabajador, entrada.monto_centavos, desdeDuplicado, codigoProducto, nombre
		)
	);
	if (!duplicado) throw new ErrorNegocio('ERROR_INTERNO', 'No pude confirmar el gasto.');
	return { gasto: aGasto(duplicado), duplicado: true };
}

interface Acumulado {
	compras: number;
	total_centavos: number;
}

interface AcumuladoRanking {
	codigo_producto: string | null;
	nombre: string;
	cantidad: number;
	unidad: string;
	total_centavos: number;
}

function redondearCantidad(valor: number): number {
	return Math.round(valor * 1000) / 1000;
}

function calcularEstadisticas(gastos: GastoDTO[]): EstadisticasGastos {
	const categorias = new Map<string, Acumulado>();
	const trabajadores = new Map<string, Acumulado>();
	const horas = Array.from({ length: 24 }, () => 0);
	const dias = new Map<string, number>();
	const ranking = new Map<string, AcumuladoRanking>();
	const tipos: Record<TipoGasto, Acumulado> = {
		FIJO: { compras: 0, total_centavos: 0 },
		VARIABLE: { compras: 0, total_centavos: 0 }
	};
	let total = 0;

	for (const gasto of gastos) {
		total += gasto.monto_centavos;
		tipos[gasto.tipo_gasto].compras += 1;
		tipos[gasto.tipo_gasto].total_centavos += gasto.monto_centavos;
		const categoria = categorias.get(gasto.categoria) ?? { compras: 0, total_centavos: 0 };
		categoria.compras += 1;
		categoria.total_centavos += gasto.monto_centavos;
		categorias.set(gasto.categoria, categoria);

		const trabajador = trabajadores.get(gasto.trabajador) ?? { compras: 0, total_centavos: 0 };
		trabajador.compras += 1;
		trabajador.total_centavos += gasto.monto_centavos;
		trabajadores.set(gasto.trabajador, trabajador);

		const hora = Number(gasto.hora_local.slice(0, 2));
		if (Number.isInteger(hora) && hora >= 0 && hora <= 23) horas[hora] += gasto.monto_centavos;
		dias.set(gasto.jornada_local, (dias.get(gasto.jornada_local) ?? 0) + gasto.monto_centavos);

		const clave = gasto.codigo_producto
			? `codigo:${gasto.codigo_producto}`
			: `libre:${claveNombreGasto(gasto.nombre)}:${gasto.unidad.toLowerCase()}`;
		const producto = ranking.get(clave) ?? {
			codigo_producto: gasto.codigo_producto,
			nombre: gasto.nombre,
			cantidad: 0,
			unidad: gasto.unidad,
			total_centavos: 0
		};
		producto.cantidad += gasto.cantidad;
		producto.total_centavos += gasto.monto_centavos;
		ranking.set(clave, producto);
	}

	return {
		total_centavos: total,
		compras: gastos.length,
		promedio_centavos: gastos.length > 0 ? Math.round(total / gastos.length) : 0,
		por_categoria: Array.from(categorias, ([categoria, valor]) => ({ categoria, ...valor }))
			.sort((a, b) => b.total_centavos - a.total_centavos || a.categoria.localeCompare(b.categoria, 'es')),
		por_trabajador: Array.from(trabajadores, ([trabajador, valor]) => ({ trabajador, ...valor }))
			.sort((a, b) => b.total_centavos - a.total_centavos || a.trabajador.localeCompare(b.trabajador, 'es')),
		por_hora: horas.map((total_centavos, hora) => ({
			hora: String(hora).padStart(2, '0') + ':00',
			total_centavos
		})),
		por_dia: Array.from(dias, ([jornada_local, total_centavos]) => ({ jornada_local, total_centavos }))
			.sort((a, b) => a.jornada_local.localeCompare(b.jornada_local)),
		por_tipo: (['FIJO', 'VARIABLE'] as const).map((tipo_gasto) => ({ tipo_gasto, ...tipos[tipo_gasto] })),
		ranking: Array.from(ranking.values())
			.map((fila) => ({ ...fila, cantidad: redondearCantidad(fila.cantidad) }))
			.sort((a, b) => b.total_centavos - a.total_centavos || b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, 'es'))
	};
}

export async function leerPanelGastos(
	db: D1Database,
	filtros: FiltrosGastos,
	ahoraMs: number
): Promise<DatosPanelGastos> {
	const filas = await todasLasFilas<FilaGasto>(
		db.prepare(SQL_GASTOS_PANEL).bind(filtros.desde, filtros.hasta)
	);
	const gastos = filas.map(aGasto);
	const lima = partesLima(ahoraMs);
	return {
		filtros,
		fecha_hoy: lima.fecha_local,
		hora_local: lima.hora_local,
		jornada_hoy: lima.jornada_local,
		gastos,
		estadisticas: calcularEstadisticas(gastos)
	};
}
