import type { DatosCarta, Respuesta } from '$lib/tipos';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, setHeaders, platform }) => {
	setHeaders({ 'cache-control': 'no-store' });
	let codigos_foto: string[] = [];
	let fallo_fotos: string | null = null;

	try {
		const fotos = platform?.env?.FOTOS;
		if (!fotos) throw new Error('Falta el binding FOTOS.');
		const listado = await fotos.list({ limit: 1000 });
		codigos_foto = listado.objects.map((objeto) => objeto.key);
	} catch {
		fallo_fotos = 'No pude consultar las fotos. Vuelve a intentar en un ratito.';
	}

	try {
		const respuesta = await fetch('/api/carta?incluir_inactivos=1');
		const sobre = (await respuesta.json()) as Respuesta<DatosCarta>;
		if (sobre.ok) return { carta: sobre.datos, fallo: null, codigos_foto, fallo_fotos };
		return { carta: null, fallo: sobre.error.mensaje, codigos_foto, fallo_fotos };
	} catch {
		return {
			carta: null,
			fallo: 'No pude cargar la carta. Vuelve a intentarlo.',
			codigos_foto,
			fallo_fotos
		};
	}
};
