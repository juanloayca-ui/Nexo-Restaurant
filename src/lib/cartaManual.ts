// =====================================================================
// src/lib/cartaManual.ts — CONTRATO §3.15 y §6.
//
// El cambio MANUAL de carta: el botón discreto "Cambiar carta" de la
// cabecera del mesero. Existe para el domingo en que se sirve algo de
// otra lista, y sobre todo para el sábado, donde `sin_servicio` obliga a
// elegir a mano antes de poder agregar nada.
//
// SOLO NAVEGADOR. El override vive en localStorage, no viaja al servidor
// y no se comparte entre meseros: cada celular decide con qué carta está
// trabajando. El servidor solo valida que el `codigo` pertenezca al
// `carta_id` que le mandan, así que un mesero puede vender un plato de la
// carta de tarde un domingo sin problema; el item guarda el `carta_id`
// con el que se vendió.
//
// EL OVERRIDE SE ANCLA A LA JORNADA, NO A LA FECHA. La jornada de
// servicio corta a las 06:00, así que uno puesto un viernes a las 20:00
// SIGUE VIGENTE ese mismo viernes a las 00:40. Atarlo a `fecha_local` lo
// tumbaba a medianoche, justo en mitad del servicio de noche, y el mesero
// se quedaba con la carta equivocada sin enterarse.
//
// Fuera de su jornada el override se ignora Y SE BORRA: dejarlo ahí haría
// que reapareciera solo la próxima vez que la jornada coincidiera.
//
// Este archivo existe para que las dos pantallas del mesero (salón y
// mesa) no lleven cada una su copia de estas reglas: si divergen, un
// celular abre una carta y el otro, otra distinta.
// =====================================================================

import type { CartaId, CartaManual } from './tipos';

/** Clave de localStorage. No cambiarla: rompería los overrides ya puestos. */
export const CLAVE_CARTA_MANUAL = 'sabores.carta_manual';

const CARTAS_VALIDAS: readonly CartaId[] = ['TARDE', 'NOCHE', 'DOMINGOS'];

function esCartaValida(valor: unknown): valor is CartaId {
	return typeof valor === 'string' && CARTAS_VALIDAS.includes(valor as CartaId);
}

/** localStorage puede reventar (modo privado, cuota llena). Nunca se propaga. */
function olvidar(): void {
	try {
		localStorage.removeItem(CLAVE_CARTA_MANUAL);
	} catch {
		// Nada que hacer: igual se limpia en memoria.
	}
}

/**
 * El override vigente para esta jornada, o null.
 * Si el guardado es de otra jornada —o está corrupto— se borra de paso.
 */
export function leerCartaManual(jornadaActual: string): CartaManual | null {
	let crudo: string | null = null;
	try {
		crudo = localStorage.getItem(CLAVE_CARTA_MANUAL);
	} catch {
		return null;
	}
	if (!crudo) return null;

	try {
		const guardado = JSON.parse(crudo) as CartaManual;
		if (!esCartaValida(guardado?.carta_id) || guardado.jornada_local !== jornadaActual) {
			olvidar();
			return null;
		}
		return guardado;
	} catch {
		olvidar();
		return null;
	}
}

/** Fija la carta a mano para la jornada en curso. Devuelve lo que quedó guardado. */
export function fijarCartaManual(cartaId: CartaId, jornadaActual: string): CartaManual {
	const nuevo: CartaManual = {
		carta_id: cartaId,
		jornada_local: jornadaActual,
		fijado_en: Date.now()
	};
	try {
		localStorage.setItem(CLAVE_CARTA_MANUAL, JSON.stringify(nuevo));
	} catch {
		// Sin localStorage el cambio dura lo que dure la página. Es preferible
		// a no dejarlo cambiar: el sábado, sin override, no se puede pedir.
	}
	return nuevo;
}

/** "Volver a la carta automática". */
export function borrarCartaManual(): void {
	olvidar();
}
