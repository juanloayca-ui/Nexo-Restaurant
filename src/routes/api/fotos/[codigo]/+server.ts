// GET /api/fotos/[codigo] — entrega una foto desde R2 con revalidacion por ETag.
// Es la unica API que devuelve bytes en vez del sobre JSON normal.

import type { RequestHandler } from './$types';

const CACHE_FOTO = 'public, max-age=31536000, immutable';
const CACHE_FOTO_AUSENTE = 'no-store';
const CODIGO_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function cabecerasFoto(objeto: R2Object): Headers {
	return new Headers({
		'Cache-Control': CACHE_FOTO,
		ETag: objeto.httpEtag,
		'Content-Type': objeto.httpMetadata?.contentType ?? 'application/octet-stream'
	});
}

function coincideEtag(valor: string | null, etag: string): boolean {
	if (!valor) return false;
	return valor
		.split(',')
		.map((parte) => parte.trim())
		.some((parte) => parte === '*' || parte === etag || parte === `W/${etag}`);
}

export const GET: RequestHandler = async ({ platform, params, request }) => {
	if (!CODIGO_VALIDO.test(params.codigo)) {
		return new Response(null, { status: 404, headers: { 'Cache-Control': CACHE_FOTO_AUSENTE } });
	}

	const fotos = platform?.env?.FOTOS;
	if (!fotos) {
		console.error('Falta el binding R2 FOTOS.');
		return new Response(null, { status: 500, headers: { 'Cache-Control': 'no-store' } });
	}

	try {
		const objeto = await fotos.get(params.codigo);
		if (!objeto) {
			return new Response(null, { status: 404, headers: { 'Cache-Control': CACHE_FOTO_AUSENTE } });
		}

		const cabeceras = cabecerasFoto(objeto);
		if (coincideEtag(request.headers.get('If-None-Match'), objeto.httpEtag)) {
			return new Response(null, { status: 304, headers: cabeceras });
		}
		return new Response(objeto.body, { status: 200, headers: cabeceras });
	} catch (error) {
		console.error('No pude leer la foto desde R2:', error);
		return new Response(null, { status: 500, headers: { 'Cache-Control': 'no-store' } });
	}
};
