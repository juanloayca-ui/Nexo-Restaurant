// =====================================================================
// POST /api/mesa/[numero]/items — agregar plato o bebida (CONTRATO §3.3)
//
// El item nace en BORRADOR: agregado en el celular pero todavía NO enviado
// a cocina. Si la mesa no tenía sesión abierta, este endpoint la abre y con
// eso arranca la rotación de la mesa (`abierta_en`).
//
// EL CLIENTE NO DECIDE QUÉ ES UN PLATO (§0.8). El cuerpo trae `carta_id` +
// `codigo` y nada más; `nombre`, `precio_centavos` y sobre todo `tipo` los
// resuelve el servidor desde src/lib/carta.ts y los congela en la fila. Si
// el navegador pudiera declarar `tipo`, un error mandaría un plato como
// bebida y la cocina no lo vería nunca. Si viniera un `tipo` en el cuerpo,
// se ignora en silencio.
//
// Congelar nombre y precio también significa que cambiar la carta mañana no
// altera las ventas de ayer.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6): la apertura de
// sesión con reintento por choque del índice único, la suma al borrador
// gemelo y el tope de 99 están allí, en un solo sitio.
// =====================================================================

import type { RequestHandler } from './$types';
import { falla, ok } from '$lib/servidor/respuesta';
import { agregarItem } from '$lib/servidor/consultas';
import type { DatosItem } from '$lib/tipos';
import {
	creado,
	errorCantidad,
	errorCuerpo,
	errorCuerpoIlegible,
	errorMesaNoExiste,
	leerCuerpo,
	limpiarNota,
	manejar,
	numeroDeMesa,
	validarCantidad,
	validarCartaId,
	validarCodigo
} from '../../../_comun';

export const POST: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const numero = numeroDeMesa(params.numero);
		if (numero === null) return errorMesaNoExiste(ahora);

		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return errorCuerpoIlegible(ahora);

		const cartaId = validarCartaId(cuerpo.carta_id);
		if (cartaId === null) {
			return falla('CARTA_INVALIDA', 'Esa carta no existe. Elige tarde, noche o domingos.', ahora);
		}

		const codigo = validarCodigo(cuerpo.codigo);
		if (codigo === null) return errorCuerpo('Falta decir qué plato es.', ahora);

		const cantidad = validarCantidad(cuerpo.cantidad);
		if (cantidad === null) return errorCantidad(ahora);

		// Una `nota` que no es texto se RECHAZA en vez de convertirse a '' en
		// silencio: el mesero cree que el "sin ají" quedó anotado y no quedó.
		const nota = limpiarNota(cuerpo.nota);
		if (nota === null) return errorCuerpo('La descripción tiene que ser texto.', ahora);

		const datos: DatosItem = await agregarItem(
			db,
			numero,
			{ carta_id: cartaId, codigo, cantidad, nota },
			ahora
		);
		return creado(ok(datos, ahora));
	});
