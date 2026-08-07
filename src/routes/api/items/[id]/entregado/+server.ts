// =====================================================================
// POST /api/items/[id]/entregado — marcar o desmarcar entregado
// (CONTRATO §3.7)
//
// Es la única transición del ciclo del plato: PEDIDO -> ENTREGADO.
// El mesero la dispara al dejar el plato en la mesa.
//
// `{ "entregado": false }` deshace un toque equivocado, y hacerlo REABRE la
// comanda: la tarjeta vuelve a la tele con su `enviada_en` ORIGINAL, en su
// posición original y con los minutos que le corresponden, que serán muchos
// y probablemente rojos. Eso es correcto y deseado: el plato lleva ese tiempo
// esperando de verdad. Falsear el contador escondería el problema.
//
// El recálculo de `completada_en` va en el MISMO batch que el cambio de
// estado (§1.3): la tarjeta nunca queda medio segundo mostrando algo que ya
// no es cierto, ni al desaparecer ni al reabrirse.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { marcarEntregado } from '$lib/servidor/consultas';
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

		const entregado = validarBooleano(cuerpo.entregado);
		if (entregado === null) {
			return errorCuerpo('Falta decir si el plato se entregó o no.', ahora);
		}

		const datos: DatosItem = await marcarEntregado(db, id, entregado, ahora);
		return ok(datos, ahora);
	});
