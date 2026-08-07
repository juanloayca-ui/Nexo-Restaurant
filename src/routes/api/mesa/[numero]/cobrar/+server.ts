// =====================================================================
// POST /api/mesa/[numero]/cobrar — cobrar y liberar la mesa (CONTRATO §3.10)
//
// Es el único endpoint que ARCHIVA UNA VENTA. Aunque la exportación a CSV
// está fuera del alcance de la etapa 1, todo lo que esa exportación va a
// necesitar tiene que quedar guardado desde el día uno (§1.5): fecha, hora,
// jornada de servicio, mesa, comensales, total, rotación, y —en las filas de
// `items`— nombre, cantidad, precio unitario, turno y tiempo de cocina.
// Los días de prueba no se repiten: lo que no se guarde hoy, se pierde.
//
// TRES DECISIONES QUE PARECEN DETALLES Y NO LO SON:
//
// 1. NUNCA se archiva una venta de S/ 0.00. Si la sesión no tiene ningún item
//    enviado Y NO ANULADO, cobrar está prohibido y se manda al mesero a
//    "Liberar mesa". El "y no anulado" es la parte que se había perdido: una
//    mesa que pidió un cuy, se lo anularon porque se acabó, y nada más, no
//    consumió nada — cobrarla archivaba una venta de S/ 0.00 en el histórico.
//
// 2. Los platos que sigan en PEDIDO se QUEDAN en PEDIDO. No se los marca
//    entregados: nadie los entregó. Su `tiempo_cocina_ms` queda NULL, y eso
//    es un dato, no un hueco. Inventar un `entregado_en` al cobrar daría un
//    tiempo de cocina falso, que es peor que no tener ninguno.
//
// 3. El total se calcula DENTRO del UPDATE, con una subconsulta, y no con el
//    número que se leyó antes. Entre la lectura y la escritura otro mesero
//    puede haber anulado un plato; el dinero se calcula sobre la fila, no
//    sobre una foto vieja.
//
// La jornada de servicio (§3.13, §1.5) es lo que hace que una venta cerrada a
// la 00:40 del sábado se archive como parte del servicio del viernes.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6). Esta ruta es
// transporte: valida tipos del cuerpo, llama y arma el sobre.
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { cobrarMesa } from '$lib/servidor/consultas';
import type { DatosCobrar } from '$lib/tipos';
import {
	errorComensales,
	errorCuerpo,
	errorCuerpoIlegible,
	errorMesaNoExiste,
	INVALIDO,
	leerCuerpo,
	manejar,
	numeroDeMesa,
	validarComensales
} from '../../../_comun';

export const POST: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const numero = numeroDeMesa(params.numero);
		if (numero === null) return errorMesaNoExiste(ahora);

		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return errorCuerpoIlegible(ahora);

		// `undefined` significa "no lo toques". Es distinto de `null`, que
		// significa "bórralo": el celular solo manda el campo cuando de verdad
		// tiene un valor que anotar (§3.6, §3.10).
		let comensales: number | null | undefined;
		if (cuerpo.comensales !== undefined) {
			const validado = validarComensales(cuerpo.comensales);
			if (validado === INVALIDO) return errorComensales(ahora);
			comensales = validado;
		}

		if (
			cuerpo.descartar_borradores !== undefined &&
			typeof cuerpo.descartar_borradores !== 'boolean'
		) {
			return errorCuerpo('No entendí si quieres descartar los platos sin enviar.', ahora);
		}

		const datos: DatosCobrar = await cobrarMesa(
			db,
			numero,
			{ comensales, descartar_borradores: cuerpo.descartar_borradores === true },
			ahora
		);
		return ok(datos, ahora);
	});
