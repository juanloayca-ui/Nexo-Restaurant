import type { RequestHandler } from './$types';
import { cambiarActivoProductoGasto } from '$lib/servidor/consultasEgresos';
import { leerCuerpo, manejar } from '../../../../_comun';
import { falla, ok } from '$lib/servidor/respuesta';

export const POST: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null || typeof cuerpo.activo !== 'boolean') {
			return falla('CUERPO_INVALIDO', 'Indica si el producto está disponible.', ahora);
		}
		return ok({
			producto: await cambiarActivoProductoGasto(db, params.codigo, cuerpo.activo, ahora)
		}, ahora);
	});
