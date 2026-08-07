// =====================================================================
// Motor de la carta editable.
//
// Los productos ya no viven en este archivo: la migración 0003 los llevó
// a Cloudflare D1 para que puedan editarse desde la aplicación. Aquí solo
// quedan reglas puras y compartidas para códigos, nombres de cartas y orden.
// =====================================================================

import type { Carta, CartaId, CategoriaProducto, Producto } from './tipos';

export const CARTAS_IDS: readonly CartaId[] = ['TARDE', 'NOCHE', 'DOMINGOS'];

export const NOMBRES_CARTA: Record<CartaId, string> = {
	TARDE: 'Turno Tarde',
	NOCHE: 'Turno Noche',
	DOMINGOS: 'Domingos Criollos'
};

const DIACRITICOS = /[\u0300-\u036f]/g;

/** Base comparable: ignora tildes, mayúsculas y espacios repetidos. */
export function claveNombreProducto(nombre: string): string {
	return nombre
		.normalize('NFD')
		.replace(DIACRITICOS, '')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();
}

/**
 * Código estable de un producto nuevo. Después de crearlo, editar su nombre
 * no cambia este código: los pedidos anteriores y su fotografía lo conservan.
 */
export function aCodigo(cartaId: CartaId, nombre: string): string {
	const base = claveNombreProducto(nombre)
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return `${cartaId.toLowerCase()}-${base}`;
}

/** Código estable, en mayúsculas, para una categoría creada por el dueño. */
export function aCodigoCategoria(nombre: string): string {
	return claveNombreProducto(nombre)
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.toUpperCase();
}

/** Orden alfabético español que ya usaba la carta original. */
export function ordenarProductos(productos: Producto[]): Producto[] {
	return productos.sort((a, b) =>
		a.nombre.localeCompare(b.nombre, 'es-PE', { sensitivity: 'base', numeric: true })
	);
}

/** Agrupa las filas de D1 por las categorías activas, en el orden administrado. */
export function agruparCartas(
	productos: Producto[],
	categorias: CategoriaProducto[]
): Record<CartaId, Carta> {
	const cartas = {} as Record<CartaId, Carta>;
	const categoriasOrdenadas = categorias
		.filter((categoria) => categoria.activo)
		.slice()
		.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es-PE'));
	for (const id of CARTAS_IDS) {
		cartas[id] = {
			id,
			nombre: NOMBRES_CARTA[id],
			categorias: categoriasOrdenadas.map((categoria) => ({
				codigo: categoria.codigo,
				nombre: categoria.nombre,
				va_a_cocina: categoria.va_a_cocina,
				orden: categoria.orden,
				productos: []
			}))
		};
	}

	for (const producto of productos) {
		const grupo = cartas[producto.carta_id].categorias.find(
			(categoria) => categoria.codigo === producto.tipo
		);
		if (grupo) grupo.productos.push(producto);
	}

	for (const id of CARTAS_IDS) {
		for (const categoria of cartas[id].categorias) ordenarProductos(categoria.productos);
	}
	return cartas;
}
