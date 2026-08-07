import type { RequestHandler } from './$types';
import type { CuerpoProductoGasto } from '$lib/tiposEgresos';
import { actualizarProductoGasto, eliminarProductoGasto } from '$lib/servidor/consultasEgresos';
import { leerCuerpo, manejar } from '../../../_comun';
import { falla, ok } from '$lib/servidor/respuesta';

export const PATCH: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (
			cuerpo === null ||
			typeof cuerpo.nombre !== 'string' ||
			typeof cuerpo.emoji !== 'string' ||
			typeof cuerpo.categoria !== 'string' ||
			typeof cuerpo.unidad !== 'string' ||
			typeof cuerpo.tipo_gasto !== 'string' ||
			typeof cuerpo.activo !== 'boolean'
		) {
			return falla('CUERPO_INVALIDO', 'Completa los datos del producto.', ahora);
		}
		return ok({
			producto: await actualizarProductoGasto(
				db,
				params.codigo,
				cuerpo as unknown as CuerpoProductoGasto,
				ahora
			)
		}, ahora);
	});

export const DELETE: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) =>
		ok({ codigo: await eliminarProductoGasto(db, params.codigo) }, ahora)
	);
