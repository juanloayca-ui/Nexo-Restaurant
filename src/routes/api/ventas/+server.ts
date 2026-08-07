// GET /api/ventas — dashboard contable, estrictamente de solo lectura.

import type { RequestHandler } from './$types';
import { leerVentas } from '$lib/servidor/consultas';
import { ok, falla } from '$lib/servidor/respuesta';
import { manejar } from '../_comun';
import { partesLima, sugerirCarta } from '$lib/turno';
import type { DatosVentas, FiltrosVentas, TurnoVentas } from '$lib/tipos';

const TURNOS: readonly TurnoVentas[] = ['TODOS', 'TARDE', 'NOCHE', 'DOMINGOS'];
const PATRON_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

function fechaValida(valor: string): boolean {
	const partes = PATRON_FECHA.exec(valor);
	if (!partes) return false;
	const anio = Number(partes[1]);
	const mes = Number(partes[2]);
	const dia = Number(partes[3]);
	if (anio < 2000 || anio > 9999 || mes < 1 || mes > 12) return false;
	const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
	const dias = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
	return dia >= 1 && dia <= dias[mes - 1];
}

export const GET: RequestHandler = ({ platform, url }) =>
	manejar(platform, async (db, ahora) => {
		const lima = partesLima(ahora);
		const desde = url.searchParams.get('desde') ?? lima.jornada_local;
		const hasta = url.searchParams.get('hasta') ?? desde;
		const turnoCrudo = url.searchParams.get('turno') ?? 'TODOS';

		if (!fechaValida(desde) || !fechaValida(hasta) || desde > hasta) {
			return falla(
				'CUERPO_INVALIDO',
				'Elige una fecha o un rango válido para revisar las ventas.',
				ahora
			);
		}
		if (!TURNOS.includes(turnoCrudo as TurnoVentas)) {
			return falla('CARTA_INVALIDA', 'Ese turno no existe.', ahora);
		}

		const filtros: FiltrosVentas = {
			desde,
			hasta,
			turno: turnoCrudo as TurnoVentas
		};
		const lectura = await leerVentas(db, filtros);
		const datos: DatosVentas = {
			filtros,
			fecha_hoy: lima.fecha_local,
			hora_local: lima.hora_local,
			sugerencia_turno: sugerirCarta(ahora),
			...lectura
		};
		return ok(datos, ahora);
	});
