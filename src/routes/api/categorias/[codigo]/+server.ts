import type { RequestHandler } from './$types';
import type {
	CuerpoCategoriaProducto,
	DatosCategoria,
	DatosCategoriaEliminada
} from '$lib/tipos';
import {
	actualizarCategoriaProducto,
	eliminarCategoriaProducto
} from '$lib/servidor/consultas';
import { leerCuerpo, manejar } from '../../_comun';
import { falla, ok } from '$lib/servidor/respuesta';

export const PATCH: RequestHandler = ({ platform, request, params }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return falla('CUERPO_INVALIDO', 'No pude leer los datos de la categoría.', ahora);
		const datos: DatosCategoria = {
			categoria: await actualizarCategoriaProducto(
				db,
				params.codigo,
				cuerpo as unknown as CuerpoCategoriaProducto,
				ahora
			)
		};
		return ok(datos, ahora);
	});

export const DELETE: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const datos: DatosCategoriaEliminada = {
			codigo: await eliminarCategoriaProducto(db, params.codigo)
		};
		return ok(datos, ahora);
	});
