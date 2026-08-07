// =====================================================================
// Carga inicial de la PANTALLA 1 (salon) desde el servidor.
//
// Se pide /api/estado (CONTRATO 3.1) durante el renderizado del
// servidor para que el mesero vea la cuadricula pintada apenas abre la
// URL, sin un salto en blanco. A partir de ahi el sondeo del navegador
// se encarga (REFRESCO_SALON_MS).
//
// Si la peticion falla NO se revienta la pagina: se devuelve
// estado: null con un mensaje en espanol. La pantalla lo muestra y el
// sondeo reintenta solo. Una pantalla rota deja al mesero sin
// herramienta; una pantalla con aviso, no.
// =====================================================================
import type { DatosEstado, Respuesta } from '$lib/tipos';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, setHeaders }) => {
	// El estado del salon cambia cada pocos segundos: jamas se cachea.
	setHeaders({ 'cache-control': 'no-store' });

	let estado: DatosEstado | null = null;
	let ahora_ms = Date.now();
	let fallo: string | null = null;

	try {
		const respuesta = await fetch('/api/estado');
		const sobre = (await respuesta.json()) as Respuesta<DatosEstado>;
		ahora_ms = sobre.ahora_ms;
		if (sobre.ok) {
			estado = sobre.datos;
		} else {
			fallo = sobre.error.mensaje;
		}
	} catch {
		fallo = 'No pude leer el estado del salón. Sigo intentando.';
	}

	return { estado, ahora_ms, fallo };
};
