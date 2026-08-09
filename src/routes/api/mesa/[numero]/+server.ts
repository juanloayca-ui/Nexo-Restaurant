// =====================================================================
// GET /api/mesa/[numero] — pantalla de una mesa (CONTRATO §3.2)
//
// `numero` es 1..11. El celular la sondea cada REFRESCO_MESA_MS (5 s)
// mientras la pantalla esté visible.
//
// Trae la vista operativa de la mesa: comandas ya enviadas de la más antigua
// a la más nueva (con bebidas, pero sin items anulados) y los borradores
// todavía sin mandar. Los anulados permanecen en la base y en la historia.
//
// Si la mesa está libre viene igual, con estado 'LIBRE', sesion_id null,
// listas vacías y totales en 0: la pantalla nunca se queda sin datos.
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import type { DatosMesa } from '$lib/tipos';
import { errorMesaNoExiste, manejar, numeroDeMesa } from '../../_comun';
import { leerMesa } from '$lib/servidor/consultas';

export const GET: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const numero = numeroDeMesa(params.numero);
		if (numero === null) return errorMesaNoExiste(ahora);

		const datos: DatosMesa = { mesa: await leerMesa(db, numero, ahora) };
		return ok(datos, ahora);
	});
