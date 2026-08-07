import type { RequestHandler } from './$types';
import { leerInicioGastos } from '$lib/servidor/consultasEgresos';
import { manejar } from '../../_comun';
import { ok } from '$lib/servidor/respuesta';

export const GET: RequestHandler = ({ platform }) =>
	manejar(platform, async (db, ahora) => ok(await leerInicioGastos(db, ahora), ahora));
