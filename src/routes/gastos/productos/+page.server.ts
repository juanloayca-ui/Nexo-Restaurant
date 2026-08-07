import type { DatosProductosGasto } from '$lib/tiposEgresos';
import type { Respuesta } from '$lib/tipos';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	try {
		const respuesta = await fetch('/api/gastos/productos?incluir_inactivos=1');
		const sobre = (await respuesta.json()) as Respuesta<DatosProductosGasto>;
		if (sobre.ok) return { inicial: sobre.datos, fallo: null };
		return { inicial: null, fallo: sobre.error.mensaje };
	} catch {
		return { inicial: null, fallo: 'No pude cargar los productos.' };
	}
};
