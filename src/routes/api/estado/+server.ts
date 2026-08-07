// =====================================================================
// GET /api/estado — cuadrícula del salón (CONTRATO §3.1)
//
// La pantalla del salón lo sondea cada REFRESCO_SALON_MS (5 s).
// Devuelve SIEMPRE las 11 mesas, ordenadas por número, existan o no
// sesiones abiertas, más la carta que corresponde a este instante.
// =====================================================================

import type { RequestHandler } from './$types';
import { leerSalon } from '$lib/servidor/consultas';
import { sugerirCarta } from '$lib/turno';
import type { DatosEstado } from '$lib/tipos';
import { manejar } from '../_comun';
import { ok } from '$lib/servidor/respuesta';

export const GET: RequestHandler = ({ platform }) =>
	manejar(platform, async (db, ahora) => {
		// sugerirCarta() deriva día y hora con Intl en America/Lima (§0.3).
		// El servidor de Cloudflare corre en UTC: aquí es exactamente donde se
		// abriría la carta equivocada si alguien usara getDay() o getHours().
		const datos: DatosEstado = {
			mesas: await leerSalon(db, ahora),
			sugerencia_carta: sugerirCarta(ahora)
		};
		return ok(datos, ahora);
	});
