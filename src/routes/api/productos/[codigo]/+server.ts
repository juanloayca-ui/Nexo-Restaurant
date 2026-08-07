// PATCH/DELETE /api/productos/[codigo] — edita o borra el catálogo.
// Borrar nunca toca items ni ventas: esos guardan sus propios datos.

import type { RequestHandler } from './$types';
import type { CuerpoProductoCarta, DatosProductoCarta, DatosProductoEliminado } from '$lib/tipos';
import { actualizarProductoCarta, eliminarProductoCarta } from '$lib/servidor/consultas';
import { falla, ok } from '$lib/servidor/respuesta';
import { leerCuerpo, manejar } from '../../_comun';

export const PATCH: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return falla('CUERPO_INVALIDO', 'No pude leer los datos del producto.', ahora);
		if (
			typeof cuerpo.nombre !== 'string' ||
			typeof cuerpo.precio_centavos !== 'number' ||
			typeof cuerpo.carta_id !== 'string' ||
			typeof cuerpo.tipo !== 'string'
		) {
			return falla('CUERPO_INVALIDO', 'Completa nombre, precio, carta y tipo.', ahora);
		}
		// PATCH no cambia disponibilidad; se conserva el valor actual que el
		// cliente manda desde la lectura más reciente de la pantalla.
		if (typeof cuerpo.activo !== 'boolean') {
			return falla('CUERPO_INVALIDO', 'Falta la disponibilidad actual del producto.', ahora);
		}
		const producto = await actualizarProductoCarta(
			db,
			params.codigo,
			cuerpo as unknown as CuerpoProductoCarta,
			ahora
		);
		const datos: DatosProductoCarta = { producto };
		return ok(datos, ahora);
	});

export const DELETE: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const datos: DatosProductoEliminado = {
			codigo: await eliminarProductoCarta(db, params.codigo)
		};
		return ok(datos, ahora);
	});
