// =====================================================================
// POST /api/mesa/[numero]/enviar — enviar a cocina (CONTRATO §3.6)
//
// Convierte TODOS los borradores de la sesión en UNA comanda nueva.
// Una comanda = una tarjeta en la tele.
//
// `enviada_en` se escribe aquí y no se vuelve a tocar jamás: de ahí salen
// los minutos y el orden de las tarjetas. En todo el repositorio no existe
// un UPDATE sobre esa columna, y ese es justamente el motivo por el que
// editar un plato no puede reiniciar el contador ni reordenar la tarjeta.
//
// EL PEDIDO TARDÍO (§7.1). Si la comanda nueva lleva al menos un PLATO,
// `por_cobrar_en` vuelve a NULL: la mesa había pedido la cuenta, pero acaba
// de pedir más comida, así que deja de estar por cobrar y vuelve a EN_COCINA
// con una tarjeta nueva y su contador en 0. Si solo lleva bebidas, la mesa
// se queda por cobrar, que es lo correcto: la cocina no tiene trabajo.
//
// Una comanda de puras bebidas nace ya completada (el recálculo de §1.3 no
// encuentra ningún plato vivo) y la tele no la muestra nunca.
//
// `comensales` es opcional y solo se escribe SI VIENE. El celular no manda
// el campo cuando no tiene un valor propio que anotar: mandar `null` a
// ciegas borraba el "¿cuántos comen?" que otro mesero acababa de escribir
// desde su celular.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { enviarACocina } from '$lib/servidor/consultas';
import type { DatosEnviar } from '$lib/tipos';
import {
	errorComensales,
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

		// "¿Cuántos comen?" nunca bloquea el envío (§8.1): es opcional.
		let comensales: number | null | undefined;
		if (cuerpo.comensales !== undefined) {
			const validado = validarComensales(cuerpo.comensales);
			if (validado === INVALIDO) return errorComensales(ahora);
			comensales = validado;
		}

		const datos: DatosEnviar = await enviarACocina(db, numero, comensales, ahora);
		return ok(datos, ahora);
	});
