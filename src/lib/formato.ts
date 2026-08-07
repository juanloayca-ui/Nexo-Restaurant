// =====================================================================
// src/lib/formato.ts — como se ESCRIBE cada dato en pantalla.
//
// Aqui no se calcula nada de negocio. Las derivaciones obligatorias del
// CONTRATO (seccion 7) viven donde el contrato dice y se reexportan
// desde aqui para que los componentes tengan una sola puerta de entrada:
//   - dinero:  src/lib/dinero.ts   (seccion 7.3)
//   - tiempo:  src/lib/tiempo.ts   (seccion 7.2)
//   - hora de Lima: src/lib/turno.ts (seccion 3.15)
//
// Duplicar esas funciones aqui seria el bug del contrato: "si dos
// modulos las calculan distinto, aparecen bugs invisibles".
//
// Todo el texto que sale de este archivo esta en espanol.
// =====================================================================

import { partesLima } from './turno';
import type { CartaId, EdadComanda, EstadoMesa } from './tipos';

// --- Reexportes: la unica implementacion sigue estando en su archivo ---
export { aCentavos, formatearSoles } from './dinero';
export { edadComanda, hayOlvido, minutosDesde } from './tiempo';

// ---------------------------------------------------------------------
// HORAS
// ---------------------------------------------------------------------

/**
 * Hora de Lima 'HH:MM' de un epoch en milisegundos.
 * Se apoya en partesLima(), que es el unico sitio del sistema donde se
 * usa Intl con timeZone 'America/Lima'. Prohibido getHours() y compania.
 */
export const formatearHoraLima = (ms: number): string => partesLima(ms).hora_local;

/** Hora de Lima en la forma cotidiana usada en avisos: "4:30 p. m.". */
export function formatearHoraCriollaLima(ms: number): string {
	const [horaTexto, minutos] = partesLima(ms).hora_local.split(':');
	const hora = Number(horaTexto);
	const horaDoce = hora % 12 || 12;
	return `${horaDoce}:${minutos} ${hora < 12 ? 'a. m.' : 'p. m.'}`;
}

/** Fecha de calendario de Lima 'YYYY-MM-DD' de un epoch en milisegundos. */
export const formatearFechaLima = (ms: number): string => partesLima(ms).fecha_local;

// ---------------------------------------------------------------------
// MINUTOS TRANSCURRIDOS
// ---------------------------------------------------------------------

/**
 * Minutos para la tarjeta de cocina y para la fila del mesero.
 * Siempre con la palabra: un numero pelado a 2 metros no se entiende.
 * 0 -> 'recién', 1 -> '1 min', 12 -> '12 min'
 */
export function formatearMinutos(minutos: number): string {
	const enteros = Math.max(0, Math.trunc(minutos));
	if (enteros === 0) return 'recién';
	return `${enteros} min`;
}

/**
 * Duracion larga, para el rato que lleva ocupada una mesa.
 * 45 -> '45 min'   ·   95 -> '1 h 35 min'   ·   120 -> '2 h'
 */
export function formatearDuracion(minutos: number): string {
	const enteros = Math.max(0, Math.trunc(minutos));
	if (enteros < 60) return formatearMinutos(enteros);
	const horas = Math.floor(enteros / 60);
	const resto = enteros % 60;
	return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

// ---------------------------------------------------------------------
// PIEZAS SUELTAS DE LA INTERFAZ
// ---------------------------------------------------------------------

/** Cantidad de un renglon de pedido. 2 -> '×2'. */
export const formatearCantidad = (cantidad: number): string => `×${Math.trunc(cantidad)}`;

/** Sillas de una mesa. 1 -> '1 silla'  ·  4 -> '4 sillas'. */
export const formatearSillas = (sillas: number): string =>
	sillas === 1 ? '1 silla' : `${sillas} sillas`;

/** Comensales anotados. null -> '' para no pintar nada. */
export const formatearComensales = (comensales: number | null): string => {
	if (comensales === null) return '';
	return comensales === 1 ? '1 comensal' : `${comensales} comensales`;
};

/** Nombre visible de cada estado de mesa. CONTRATO seccion 2. */
export const ETIQUETA_ESTADO_MESA: Record<EstadoMesa, string> = {
	LIBRE: 'Libre',
	EN_COCINA: 'En cocina',
	COMIENDO: 'Comiendo',
	POR_COBRAR: 'Por cobrar'
};

/**
 * Nombre visible de cada carta. Son los mismos tres nombres del CONTRATO
 * (seccion 3.15 y seccion 4); se declaran aqui para que la interfaz no
 * los reescriba a mano en cada pantalla.
 */
export const NOMBRES_CARTA: Record<CartaId, string> = {
	TARDE: 'Turno Tarde',
	NOCHE: 'Turno Noche',
	DOMINGOS: 'Domingos Criollos'
};

/** Lectura de la antiguedad de una comanda, para lectores de pantalla. */
export const ETIQUETA_EDAD: Record<EdadComanda, string> = {
	VERDE: 'recién entrada',
	AMBAR: 'va demorando',
	ROJO: 'muy demorada'
};

/** Sufijo de la clase CSS segun la antiguedad: 'verde' | 'ambar' | 'rojo'. */
export const claseEdad = (edad: EdadComanda): string => edad.toLowerCase();

/** Sufijo de la clase CSS segun el estado de mesa: 'libre', 'en-cocina'… */
export const claseEstadoMesa = (estado: EstadoMesa): string =>
	estado.toLowerCase().replace('_', '-');

// --- Textos fijos del CONTRATO seccion 8.9 (no reescribirlos a mano) ---
export const MARCA_EDITADO = '(editado)';
export const MARCA_ANULADO = 'ANULADO';
export const ETIQUETA_DESCRIPCION = 'Descripción';
export const ETIQUETA_ENTREGADO = 'Entregado';
export const ETIQUETA_ANULAR = 'Anular plato';
export const ETIQUETA_ENVIAR = 'Enviar a cocina';
export const ETIQUETA_BEBIDA = 'Agregar bebida';
export const ETIQUETA_COBRAR = 'Cobrar y cerrar mesa';
export const ETIQUETA_POR_COBRAR = 'Pidieron la cuenta';
export const ETIQUETA_LIBERAR = 'Liberar mesa';
export const ETIQUETA_CANCELAR = 'Cancelar el pedido';
export const ETIQUETA_COMENSALES = '¿Cuántos comen?';
export const ETIQUETA_CAMBIAR_CARTA = 'Cambiar carta';
export const ETIQUETA_CARTA_AUTOMATICA = 'Volver a la carta automática';
export const ETIQUETA_SIN_SERVICIO = 'Hoy no hay servicio';
