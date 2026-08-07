import type { DatosVentas, Respuesta } from '$lib/tipos';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, setHeaders, url }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const parametros = new URLSearchParams();
	for (const nombre of ['desde', 'hasta', 'turno']) {
		const valor = url.searchParams.get(nombre);
		if (valor) parametros.set(nombre, valor);
	}
	const sufijo = parametros.size > 0 ? `?${parametros.toString()}` : '';

	try {
		const respuesta = await fetch(`/api/ventas${sufijo}`);
		const sobre = (await respuesta.json()) as Respuesta<DatosVentas>;
		if (sobre.ok) return { inicial: sobre.datos, ahora_ms: sobre.ahora_ms, fallo: null };
		return { inicial: null, ahora_ms: sobre.ahora_ms, fallo: sobre.error.mensaje };
	} catch {
		return {
			inicial: null,
			ahora_ms: Date.now(),
			fallo: 'No pude cargar las ventas. Vuelve a intentarlo.'
		};
	}
};
