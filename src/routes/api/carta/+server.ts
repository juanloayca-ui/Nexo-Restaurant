// GET /api/carta — catálogo vigente respaldado por D1.
// Por defecto solo devuelve productos activos. La pantalla de edición usa
// ?incluir_inactivos=1 para poder reactivar lo que se agotó.

import type { RequestHandler } from './$types';
import { sugerirCarta } from '$lib/turno';
import type { DatosCarta } from '$lib/tipos';
import { leerCartas, leerCategoriasProducto } from '$lib/servidor/consultas';
import { manejar } from '../_comun';
import { ok } from '$lib/servidor/respuesta';

export const GET: RequestHandler = ({ platform, url }) =>
	manejar(platform, async (db, ahora) => {
		const incluirInactivos = url.searchParams.get('incluir_inactivos') === '1';
		const [cartas, categorias] = await Promise.all([
			leerCartas(db, ahora, incluirInactivos),
			leerCategoriasProducto(db, incluirInactivos)
		]);
		const datos: DatosCarta = {
			sugerencia: sugerirCarta(ahora),
			categorias,
			cartas
		};
		return ok(datos, ahora);
	});
