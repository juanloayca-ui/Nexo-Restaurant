import type { RequestHandler } from './$types';
import type { CuerpoCategoriaProducto, DatosCategoria, DatosCategorias } from '$lib/tipos';
import { crearCategoriaProducto, leerCategoriasProducto } from '$lib/servidor/consultas';
import { creado, leerCuerpo, manejar } from '../_comun';
import { falla, ok } from '$lib/servidor/respuesta';

export const GET: RequestHandler = ({ platform }) =>
	manejar(platform, async (db, ahora) => {
		const datos: DatosCategorias = { categorias: await leerCategoriasProducto(db) };
		return ok(datos, ahora);
	});

export const POST: RequestHandler = ({ platform, request }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return falla('CUERPO_INVALIDO', 'No pude leer los datos de la categoría.', ahora);
		const datos: DatosCategoria = {
			categoria: await crearCategoriaProducto(db, cuerpo as unknown as CuerpoCategoriaProducto, ahora)
		};
		return creado(ok(datos, ahora));
	});
