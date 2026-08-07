import type { DatosInicioGastos } from '$lib/tiposEgresos';
import type { Respuesta } from '$lib/tipos';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	try {
		const respuesta = await fetch('/api/gastos/inicio');
		const sobre = (await respuesta.json()) as Respuesta<DatosInicioGastos>;
		if (sobre.ok) return { inicial: sobre.datos, fallo: null };
		return { inicial: null, fallo: sobre.error.mensaje };
	} catch {
		return { inicial: null, fallo: 'No pude cargar los productos. Vuelve a intentar.' };
	}
};
