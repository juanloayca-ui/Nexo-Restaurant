// =====================================================================
// POST /api/mesa/[numero]/cancelar — el cliente canceló el pedido
//
// El caso real: la mesa ya pidió, la cocina puede haber cocinado, y el
// cliente se arrepiente y se va. Antes de este endpoint el mesero tenía que
// anular plato por plato y recién entonces liberar la mesa; en pleno
// servicio eso no lo hace nadie y la mesa se quedaba ocupada por un
// fantasma el resto del turno.
//
// EN QUÉ SE DIFERENCIA DE `liberar`:
//   liberar  -> la mesa se abrió por error y NO consumió nada. Si consumió,
//               responde 409 y te manda a cobrarla.
//   cancelar -> sí había pedido y se cancela igual. No comprueba consumo,
//               porque cancelar un pedido que existe es justo su motivo.
// Los dos botones conviven a propósito: son dos situaciones distintas y
// juntarlos haría fácil borrar por accidente un pedido de verdad.
//
// DECISIÓN DEL CLIENTE: no se archiva como pérdida, se borra sin dejar
// rastro. Se le advirtió que así no podrá medir cuánto le cancelan al mes
// y lo eligió igual (ver el comentario de cancelarPedido en consultas.ts).
//
// Es IRREVERSIBLE: la pantalla del mesero tiene que confirmar antes.
//
// Idempotente: si la mesa ya estaba libre, responde 200 sin hacer nada.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { cancelarPedido } from '$lib/servidor/consultas';
import type { DatosMesaSola } from '$lib/tipos';
import { errorMesaNoExiste, manejar, numeroDeMesa } from '../../../_comun';

export const POST: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const numero = numeroDeMesa(params.numero);
		if (numero === null) return errorMesaNoExiste(ahora);

		const datos: DatosMesaSola = await cancelarPedido(db, numero, ahora);
		return ok(datos, ahora);
	});
