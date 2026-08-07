// POST /api/productos/[codigo]/activo — activar o desactivar con un toque.

import type { RequestHandler } from './$types';
import type { DatosProductoCarta } from '$lib/tipos';
import { cambiarActivoProductoCarta } from '$lib/servidor/consultas';
import { falla, ok } from '$lib/servidor/respuesta';
import { leerCuerpo, manejar } from '../../../_comun';

export const POST: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null || typeof cuerpo.activo !== 'boolean') {
			return falla('CUERPO_INVALIDO', 'Indica si el producto está disponible.', ahora);
		}
		const datos: DatosProductoCarta = {
			producto: await cambiarActivoProductoCarta(db, params.codigo, cuerpo.activo, ahora)
		};
		return ok(datos, ahora);
	});
