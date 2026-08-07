// POST/DELETE /api/productos/[codigo]/agotado — agotamiento temporal y regreso manual.

import type { RequestHandler } from './$types';
import type { DatosProductoCarta } from '$lib/tipos';
import { marcarProductoAgotado, restaurarProductoAgotado } from '$lib/servidor/consultas';
import { ok } from '$lib/servidor/respuesta';
import { manejar } from '../../../_comun';

export const POST: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const datos: DatosProductoCarta = {
			producto: await marcarProductoAgotado(db, params.codigo, ahora)
		};
		return ok(datos, ahora);
	});

export const DELETE: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const datos: DatosProductoCarta = {
			producto: await restaurarProductoAgotado(db, params.codigo, ahora)
		};
		return ok(datos, ahora);
	});
