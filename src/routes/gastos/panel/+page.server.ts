import type { DatosPanelGastos } from '$lib/tiposEgresos';
import type { Respuesta } from '$lib/tipos';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, setHeaders, url }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const parametros = new URLSearchParams();
	for (const nombre of ['desde', 'hasta']) {
		const valor = url.searchParams.get(nombre);
		if (valor) parametros.set(nombre, valor);
	}
	const sufijo = parametros.size ? `?${parametros.toString()}` : '';
	try {
		const respuesta = await fetch(`/api/gastos${sufijo}`);
		const sobre = (await respuesta.json()) as Respuesta<DatosPanelGastos>;
		if (sobre.ok) return { inicial: sobre.datos, ahora_ms: sobre.ahora_ms, fallo: null };
		return { inicial: null, ahora_ms: sobre.ahora_ms, fallo: sobre.error.mensaje };
	} catch {
		return { inicial: null, ahora_ms: Date.now(), fallo: 'No pude cargar los gastos.' };
	}
};
