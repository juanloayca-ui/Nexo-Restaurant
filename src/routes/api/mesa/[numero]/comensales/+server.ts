// =====================================================================
// POST /api/mesa/[numero]/comensales — anotar cuántos comen (CONTRATO §3.11)
//
// Dato opcional del turno, pero es uno de los campos que la §8 de la
// especificación exige guardar en cada venta archivada, así que se puede
// corregir en cualquier momento mientras la mesa siga abierta.
//
// Rango 1..30. `null` borra el dato (el mesero se equivocó y prefiere
// dejarlo en blanco antes que mentir en el archivo de ventas).
//
// Aquí el campo es OBLIGATORIO en el cuerpo, al revés que en /enviar y
// /cobrar: mandar `{}` sería ambiguo entre "no lo cambies" y "bórralo", y
// adivinar con la cuenta de alguien no es opción.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { fijarComensales } from '$lib/servidor/consultas';
import type { DatosMesaSola } from '$lib/tipos';
import {
	errorComensales,
	errorCuerpo,
	errorCuerpoIlegible,
	errorMesaNoExiste,
	INVALIDO,
	leerCuerpo,
	manejar,
	numeroDeMesa,
	validarComensales
} from '../../../_comun';

export const POST: RequestHandler = ({ platform, params, request }) =>
	manejar(platform, async (db, ahora) => {
		const numero = numeroDeMesa(params.numero);
		if (numero === null) return errorMesaNoExiste(ahora);

		const cuerpo = await leerCuerpo(request);
		if (cuerpo === null) return errorCuerpoIlegible(ahora);

		if (!('comensales' in cuerpo)) {
			return errorCuerpo('Falta decir cuántos comen.', ahora);
		}

		const comensales = validarComensales(cuerpo.comensales);
		if (comensales === INVALIDO) return errorComensales(ahora);

		const datos: DatosMesaSola = await fijarComensales(
			db,
			numero,
			comensales === undefined ? null : comensales,
			ahora
		);
		return ok(datos, ahora);
	});
