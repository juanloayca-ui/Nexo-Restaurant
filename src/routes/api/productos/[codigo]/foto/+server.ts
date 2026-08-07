// PUT/DELETE /api/productos/[codigo]/foto — administra la foto de un plato en R2.

import type { RequestHandler } from './$types';
import type { DatosFotoEliminada, DatosFotoProducto, FotoProductoDTO } from '$lib/tipos';
import {
	leerProductoCartaPorCodigo,
	marcarFotoProductoActualizada
} from '$lib/servidor/consultas';
import { obtenerFotos } from '$lib/servidor/db';
import { falla, ok } from '$lib/servidor/respuesta';
import { manejar } from '../../../_comun';

const TAMANO_MAXIMO = 300 * 1024;
const CODIGO_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TIPOS_PERMITIDOS = new Set<FotoProductoDTO['tipo_contenido']>([
	'image/jpeg',
	'image/png',
	'image/webp'
]);

function tipoPermitido(valor: string | null): FotoProductoDTO['tipo_contenido'] | null {
	if (!valor) return null;
	const tipo = valor.split(';', 1)[0].trim().toLowerCase() as FotoProductoDTO['tipo_contenido'];
	return TIPOS_PERMITIDOS.has(tipo) ? tipo : null;
}

export const PUT: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const producto = await leerProductoCartaPorCodigo(db, params.codigo, ahora);
		if (!producto) {
			return falla('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.', ahora);
		}
		if (producto.tipo !== 'PLATO') {
			return falla('CUERPO_INVALIDO', 'Las bebidas no llevan foto. Elige un plato.', ahora);
		}

		const tipo = tipoPermitido(request.headers.get('Content-Type'));
		if (!tipo) {
			return falla(
				'CUERPO_INVALIDO',
				'La foto tiene que ser JPG, PNG o WebP. Ese archivo no sirve.',
				ahora
			);
		}

		const tamanoAnunciado = Number(request.headers.get('Content-Length'));
		if (Number.isFinite(tamanoAnunciado) && tamanoAnunciado > TAMANO_MAXIMO) {
			return falla('CUERPO_INVALIDO', 'La foto pesa más de 300 KB. Elige otra.', ahora);
		}

		const cuerpo = await request.arrayBuffer();
		if (cuerpo.byteLength === 0) {
			return falla('CUERPO_INVALIDO', 'La foto llegó vacía. Vuelve a elegirla.', ahora);
		}
		if (cuerpo.byteLength > TAMANO_MAXIMO) {
			return falla('CUERPO_INVALIDO', 'La foto pesa más de 300 KB. Elige otra.', ahora);
		}

		const objeto = await obtenerFotos(platform).put(params.codigo, cuerpo, {
			httpMetadata: { contentType: tipo }
		});
		await marcarFotoProductoActualizada(db, params.codigo, ahora);
		const foto: FotoProductoDTO = {
			codigo: params.codigo,
			tipo_contenido: tipo,
			tamano_bytes: cuerpo.byteLength,
			etag: objeto.etag
		};
		const datos: DatosFotoProducto = { foto };
		return ok(datos, ahora);
	});

export const DELETE: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		if (!CODIGO_VALIDO.test(params.codigo)) {
			return falla('PRODUCTO_NO_EN_CARTA', 'Ese producto ya no existe en la carta.', ahora);
		}
		await obtenerFotos(platform).delete(params.codigo);
		await marcarFotoProductoActualizada(db, params.codigo, ahora);
		const datos: DatosFotoEliminada = { codigo: params.codigo, eliminada: true };
		return ok(datos, ahora);
	});
