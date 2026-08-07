import type { ProductoGastoDTO } from './tiposEgresos';

export const EMOJIS_GASTO = [
	'🫒', '🐟', '🍗', '🥩', '🥬', '🍚', '🥤', '🔥', '🧂', '➕',
	'🥔', '🥚', '🥛', '🧀', '🍅', '🧅', '🧽', '🧴', '📦', '💡'
] as const;

export const UNIDADES_GASTO = [
	'Kg', 'Gramos', 'Litros', 'Mililitros', 'Unidad', 'Paquete', 'Caja', 'Saco', 'Balón'
] as const;

const DIACRITICOS = /[\u0300-\u036f]/g;

export function claveNombreGasto(nombre: string): string {
	return nombre
		.normalize('NFD')
		.replace(DIACRITICOS, '')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();
}

export function aCodigoGasto(nombre: string): string {
	const base = claveNombreGasto(nombre)
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return `gasto-${base}`;
}

export function ordenarProductosGasto(productos: ProductoGastoDTO[]): ProductoGastoDTO[] {
	return productos.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es-PE'));
}

export function textoLimpio(valor: string, maximo: number): string {
	return valor.trim().replace(/\s+/g, ' ').slice(0, maximo);
}

export function cantidadDesdeTexto(texto: string): number | null {
	const limpio = texto.trim().replace(',', '.');
	if (!/^\d+(?:\.\d{1,3})?$/.test(limpio)) return null;
	const cantidad = Number(limpio);
	return Number.isFinite(cantidad) && cantidad > 0 ? cantidad : null;
}

export function montoDesdeTexto(texto: string): number | null {
	const limpio = texto.trim().replace(',', '.');
	if (!/^\d+(?:\.\d{1,2})?$/.test(limpio)) return null;
	const monto = Number(limpio);
	if (!Number.isFinite(monto) || monto <= 0) return null;
	return Math.round(monto * 100);
}
