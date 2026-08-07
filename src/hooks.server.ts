// =====================================================================
// src/hooks.server.ts — CONTRATO §6.2.
//
// Decide la ESCALA de la interfaz en el SERVIDOR y la escribe en el
// atributo `data-escala` de <html> (el marcador %escala% de app.html).
//
// Hay dos escalas y las elige la RUTA, no el ancho de la pantalla: una
// tele y un celular pueden medir parecido en píxeles, pero uno se lee a
// 2 metros y el otro a 30 centímetros.
//
//   /cocina  -> 'tv'       letra grande, fondo oscuro, sin interacción
//   el resto -> 'celular'  escala táctil del mesero
//
// POR QUÉ AQUÍ Y NO EN UN +layout.svelte: un layout no puede poner
// atributos en <html> sin un onMount, y un onMount en la tele significa
// que el cocinero ve medio segundo de letra de celular en cada carga.
// Resuelto en el servidor, el HTML sale ya con la escala correcta.
// =====================================================================

import type { Handle } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
	const escala = event.url.pathname.startsWith('/cocina') ? 'tv' : 'celular';
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%escala%', escala)
	});
};
