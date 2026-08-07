// POST /api/productos — agrega un producto a la carta editable.

import type { RequestHandler } from './$types';
import type { CuerpoProductoCarta, DatosProductoCarta } from '$lib/tipos';
import { crearProductoCarta } from '$lib/servidor/consultas';
import { falla, ok } from '$lib/servidor/respuesta';
import { creado, leerCuerpo, manejar } from '../_comun';

export const POST: RequestHandler = ({ platform, request }) =>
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
		const entrada = { ...cuerpo, activo: true } as unknown as CuerpoProductoCarta;
		const datos: DatosProductoCarta = { producto: await crearProductoCarta(db, entrada, ahora) };
		return creado(ok(datos, ahora));
	});
