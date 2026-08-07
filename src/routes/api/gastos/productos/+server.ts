import type { RequestHandler } from './$types';
import type { CuerpoProductoGasto } from '$lib/tiposEgresos';
import { crearProductoGasto, leerProductosGasto } from '$lib/servidor/consultasEgresos';
import { creado, leerCuerpo, manejar } from '../../_comun';
import { falla, ok } from '$lib/servidor/respuesta';

export const GET: RequestHandler = ({ platform, url }) =>
	manejar(platform, async (db, ahora) => {
		const productos = await leerProductosGasto(
			db,
			url.searchParams.get('incluir_inactivos') === '1'
		);
		return ok({ productos }, ahora);
	});

export const POST: RequestHandler = ({ platform, request }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (
			cuerpo === null ||
			typeof cuerpo.nombre !== 'string' ||
			typeof cuerpo.emoji !== 'string' ||
			typeof cuerpo.categoria !== 'string' ||
			typeof cuerpo.unidad !== 'string' ||
			typeof cuerpo.tipo_gasto !== 'string'
		) {
			return falla('CUERPO_INVALIDO', 'Completa los datos del producto.', ahora);
		}
		const entrada = { ...cuerpo, activo: true } as unknown as CuerpoProductoGasto;
		return creado(ok({ producto: await crearProductoGasto(db, entrada, ahora) }, ahora));
	});
