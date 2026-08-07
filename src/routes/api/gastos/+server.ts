import type { RequestHandler } from './$types';
import type { CuerpoCrearGasto, DatosPanelGastos, FiltrosGastos } from '$lib/tiposEgresos';
import { crearGasto, leerPanelGastos } from '$lib/servidor/consultasEgresos';
import { partesLima } from '$lib/turno';
import { creado, leerCuerpo, manejar } from '../_comun';
import { falla, ok } from '$lib/servidor/respuesta';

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
		const jornada = partesLima(ahora).jornada_local;
		const desde = url.searchParams.get('desde') ?? jornada;
		const hasta = url.searchParams.get('hasta') ?? desde;
		if (!fechaValida(desde) || !fechaValida(hasta) || desde > hasta) {
			return falla('CUERPO_INVALIDO', 'Elige una fecha o un rango válido.', ahora);
		}
		const filtros: FiltrosGastos = { desde, hasta };
		const datos: DatosPanelGastos = await leerPanelGastos(db, filtros, ahora);
		return ok(datos, ahora);
	});

export const POST: RequestHandler = ({ platform, request }) =>
	manejar(platform, async (db, ahora) => {
		const cuerpo = await leerCuerpo(request);
		if (
			cuerpo === null ||
			!(cuerpo.codigo_producto === null || typeof cuerpo.codigo_producto === 'string') ||
			typeof cuerpo.cantidad !== 'number' ||
			typeof cuerpo.monto_centavos !== 'number' ||
			typeof cuerpo.trabajador !== 'string' ||
			!(cuerpo.nombre_otro === undefined || typeof cuerpo.nombre_otro === 'string') ||
			!(cuerpo.unidad === undefined || typeof cuerpo.unidad === 'string') ||
			!(cuerpo.observacion === undefined || typeof cuerpo.observacion === 'string')
		) {
			return falla('CUERPO_INVALIDO', 'Revisa los datos del gasto.', ahora);
		}
		const datos = await crearGasto(db, cuerpo as unknown as CuerpoCrearGasto, ahora);
		return datos.duplicado ? ok(datos, ahora) : creado(ok(datos, ahora));
	});
