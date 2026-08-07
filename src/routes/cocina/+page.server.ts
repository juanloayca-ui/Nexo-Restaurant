// =====================================================================
//  COCINA — carga en el servidor.
//
//  Por que existe: la tele se enciende sola cada manana y se recarga
//  despues de cada corte de luz. Sin esta carga, el cocinero veria la
//  cuadricula vacia hasta que el primer sondeo del navegador respondiera
//  (hasta 3 segundos, mas el arranque del JavaScript). Con ella, la
//  pagina llega del servidor ya pintada con las comandas vivas.
//
//  No consulta la base directamente: pide /api/cocina con el fetch de
//  SvelteKit, que resuelve la ruta dentro del mismo Worker sin salir a
//  la red. Asi la unica consulta de cocina sigue estando en un solo
//  lugar (CONTRATO 1.3 y 3.13) y esta pagina no puede desviarse de
//  ella ni filtrar un precio o una bebida por su cuenta.
//
//  Si el endpoint todavia no existe, responde error o tarda, esta carga
//  NUNCA revienta: devuelve datos nulos y el sondeo del navegador se
//  encarga. Una tele en blanco con un error de SvelteKit seria el peor
//  resultado posible en mitad del servicio.
// =====================================================================

import type { PageServerLoad } from './$types';
import type { DatosCocina, Respuesta } from '$lib/tipos';

/** Depende de la base: jamas se prerenderiza. */
export const prerender = false;

export const load: PageServerLoad = async ({ fetch, setHeaders }) => {
	// La tele no debe recibir nunca una copia guardada de la comanda.
	setHeaders({ 'cache-control': 'no-store' });

	const vacio: { inicial: DatosCocina | null; ahora_ms: number | null } = {
		inicial: null,
		ahora_ms: null
	};

	try {
		const respuesta = await fetch('/api/cocina', {
			headers: { accept: 'application/json' }
		});
		if (!respuesta.ok) return vacio;

		const sobre = (await respuesta.json()) as Respuesta<DatosCocina>;
		if (!sobre.ok) return vacio;

		return { inicial: sobre.datos, ahora_ms: sobre.ahora_ms };
	} catch {
		// Sin conexion a la base al momento de cargar: la pagina igual se
		// pinta y el sondeo la llena en cuanto vuelva.
		return vacio;
	}
};
