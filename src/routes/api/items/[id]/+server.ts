// =====================================================================
// PATCH  /api/items/[id] — editar cantidad o descripción (CONTRATO §3.4)
// DELETE /api/items/[id] — quitar un borrador                  (§3.5)
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6). Estas dos
// funciones son transporte: validan tipos del cuerpo y arman el sobre.
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { editarItem, eliminarBorrador } from '$lib/servidor/consultas';
import type { CuerpoEditarItem, DatosItem, DatosMesaSola } from '$lib/tipos';
import {
	errorCantidad,
	errorCuerpo,
	errorCuerpoIlegible,
	errorItemNoExiste,
	idDeRuta,
	leerCuerpo,
	limpiarNota,
	manejar,
	validarCantidad
} from '../../_comun';

// ---------------------------------------------------------------------
// PATCH — editar
// ---------------------------------------------------------------------
//
// Si el item sigue en BORRADOR se modifica y NO se marca como editado:
// todavía no lo vio nadie, no hay nada que avisar.
//
// Si ya se envió (PEDIDO o ENTREGADO) se modifica y se marca editado = 1 con
// su `editado_en`. Eso es TODO lo que pasa. No se toca `comandas.enviada_en`,
// no se reordena la tarjeta de la tele, no se reinicia el contador de minutos
// y no se reabre una comanda ya completada. Si el cliente quiere más comida,
// se agrega un item nuevo y se manda otra comanda.
//
// Tampoco se recalcula `completada_en`: editar no cambia el estado de ningún
// plato, y §1.3 solo obliga a recalcular tras un cambio de estado, una
// anulación o la creación de una comanda.
// ---------------------------------------------------------------------

export const PATCH: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const id = idDeRuta(params.id);
		if (id === null) return errorItemNoExiste(ahora);

		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return errorCuerpoIlegible(ahora);

		const tieneCantidad = cuerpo.cantidad !== undefined;
		const tieneNota = cuerpo.nota !== undefined;
		if (!tieneCantidad && !tieneNota) {
			return errorCuerpo('Dime qué quieres cambiar: la cantidad o la descripción.', ahora);
		}

		const cambios: CuerpoEditarItem = {};

		if (tieneCantidad) {
			const validada = validarCantidad(cuerpo.cantidad);
			if (validada === null) return errorCantidad(ahora);
			cambios.cantidad = validada;
		}

		if (tieneNota) {
			const limpia = limpiarNota(cuerpo.nota);
			if (limpia === null) return errorCuerpo('La descripción tiene que ser texto.', ahora);
			cambios.nota = limpia;
		}

		const datos: DatosItem = await editarItem(db, id, cambios, ahora);
		return ok(datos, ahora);
	});

// ---------------------------------------------------------------------
// DELETE — quitar un borrador
// ---------------------------------------------------------------------
//
// Permitido SOLO en BORRADOR. Un plato que ya se fue a cocina no se borra
// nunca: se anula (§1.4). Borrarlo perdería el rastro de que se pidió, y con
// él el dato de cuántos platos se caen por servicio.
//
// Si al quitarlo la sesión se queda sin ningún item, la sesión también se
// borra y la mesa vuelve a estar libre de verdad, con la rotación sin
// arrancar (§1.1). Es la segunda y última excepción a "aquí no se borra nada".
//
// El borrado de la sesión comprueba que tampoco le queden COMANDAS: una
// comanda vacía —la que deja un envío cortado a medio camino— apunta a la
// sesión por clave foránea, y borrarla igual reventaba el batch entero con
// FOREIGN KEY constraint failed, dejando la mesa ocupada sin salida.
// ---------------------------------------------------------------------

export const DELETE: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const id = idDeRuta(params.id);
		if (id === null) return errorItemNoExiste(ahora);

		const datos: DatosMesaSola = await eliminarBorrador(db, id, ahora);
		return ok(datos, ahora);
	});
