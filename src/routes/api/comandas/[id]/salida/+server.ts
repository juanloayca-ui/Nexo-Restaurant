// =====================================================================
// POST /api/comandas/[id]/salida — "esta comanda ya salió de la cocina"
//
// Lo marca el COCINERO desde la tele, con el control del televisor, de un
// solo toque del botón OK. Es POR COMANDA: una tarjeta, un botón. Al
// marcarla, la tarjeta desaparece de la pantalla de la cocina.
//
// Cuerpo: { "deshacer": true } para deshacerla. Ausente o vacío = marcar,
// que es el caso normal: el control manda un toque, no un formulario.
//
// ESTO NO ES "ENTREGADO", Y NO PUEDE SERLO:
//   - salió de cocina -> lo dice el cocinero. Apaga la tarjeta de la tele.
//   - entregado       -> lo dice el mesero desde su celular. Cierra el
//                        plato y apaga el parpadeo de olvido de los 15 min.
// Un plato puede salir de la cocina y quedarse en el mostrador sin que
// nadie lo lleve a la mesa: ese es exactamente el olvido que el aviso del
// mesero tiene que seguir cazando. Si esta marca tocara los items, el
// sistema se quedaría ciego justo en el caso que le importa al cliente.
// Por eso escribe UNA columna de `comandas` y ninguna de `items`.
//
// IDEMPOTENTE en los dos sentidos, a propósito: el control del televisor
// rebota y repite el toque. Marcar dos veces no pisa la hora original de
// salida; deshacer dos veces no es un error. Las dos responden 200.
// Deshacer se puede siempre: es lo que sostiene la ventana de 6 segundos
// en que la tarjeta se queda apagada antes de irse.
//
// El único desenlace malo posible es 404 COMANDA_NO_EXISTE. En la cocina no
// hay teclado ni nadie mirando mensajes de error: cuantos menos caminos de
// error, mejor. Que la mesa ya se haya cobrado no es un error aquí — la
// tarjeta ya no estaba en la tele y la marca es inofensiva.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { falla, ok } from '$lib/servidor/respuesta';
import { marcarSalidaCocina } from '$lib/servidor/consultas';
import type { DatosSalida } from '$lib/tipos';
import {
	errorCuerpo,
	errorCuerpoIlegible,
	idDeRuta,
	leerCuerpo,
	manejar,
	validarBooleano
} from '../../../_comun';

export const POST: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const id = idDeRuta(params.id);
		if (id === null) {
			return falla('COMANDA_NO_EXISTE', 'Ese pedido ya no está en la cocina.', ahora);
		}

		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return errorCuerpoIlegible(ahora);

		// El campo es opcional y por defecto es false: un POST con el cuerpo
		// vacío marca la salida. Si viene, tiene que ser un booleano de verdad;
		// un "true" en texto se rechaza en vez de interpretarse, porque
		// adivinar aquí significa deshacer una salida que el cocinero quería
		// marcar (o al revés) sin que nadie se entere.
		const deshacer =
			cuerpo.deshacer === undefined ? false : validarBooleano(cuerpo.deshacer);
		if (deshacer === null) {
			return errorCuerpo('No entendí si es marcar la salida o deshacerla.', ahora);
		}

		const datos: DatosSalida = await marcarSalidaCocina(db, id, deshacer, ahora);
		return ok(datos, ahora);
	});
