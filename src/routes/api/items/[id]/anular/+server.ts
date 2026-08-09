// =====================================================================
// POST /api/items/[id]/anular — anular o restituir un plato ya enviado
// (CONTRATO §3.8, §1.4)
//
// El caso "se acabó el cuy". `anulado` es una MARCA, igual que `editado`, no
// un estado nuevo: el ciclo del plato sigue siendo PEDIDO -> ENTREGADO, tal
// como lo fijó el cliente.
//
// Sin esta marca, un plato que la cocina no puede preparar se quedaría en
// PEDIDO para siempre: retendría la tarjeta en la tele, mantendría la mesa en
// EN_COCINA y —lo grave— se le cobraría al cliente un plato que nunca comió.
// Bajar la cantidad a cero no sirve: el CHECK exige cantidad > 0, y debe
// seguir exigiéndolo.
//
// Un item anulado no suma al total, no retiene la comanda, no dispara aviso
// de olvido, no se puede editar ni marcar entregado. Pero NUNCA se borra:
// queda en el detalle de la venta con anulado = 1, que es exactamente el dato
// que interesa mirar después.
//
// Una vez confirmado, el item desaparece de las vistas operativas de mesa y
// cocina. La consulta histórica por item/comanda lo conserva y este endpoint
// sigue pudiendo restituirlo de forma interna mientras la sesión esté abierta.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { anularItem } from '$lib/servidor/consultas';
import type { DatosItem } from '$lib/tipos';
import {
	errorCuerpo,
	errorCuerpoIlegible,
	errorItemNoExiste,
	idDeRuta,
	leerCuerpo,
	manejar,
	validarBooleano
} from '../../../_comun';

export const POST: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const id = idDeRuta(params.id);
		if (id === null) return errorItemNoExiste(ahora);

		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return errorCuerpoIlegible(ahora);

		const anulado = validarBooleano(cuerpo.anulado);
		if (anulado === null) {
			return errorCuerpo('Falta decir si el plato se anula o se restituye.', ahora);
		}

		// El total de la mesa ya viene bajado: el resumen se relee después del
		// batch, dentro de anularItem().
		const datos: DatosItem = await anularItem(db, id, anulado, ahora);
		return ok(datos, ahora);
	});
