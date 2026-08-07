// =====================================================================
// POST /api/mesa/[numero]/por-cobrar — pidieron la cuenta (CONTRATO §3.9)
//
// Es el ÚNICO estado manual de la mesa junto con LIBRE: solo el mesero sabe
// que el cliente pidió la cuenta, no hay forma de deducirlo de los platos.
//
// Idempotente a propósito: si ya estaba marcada, no se pisa la hora original.
// Dos meseros tocando el botón a la vez dejan el mismo resultado.
//
// No afecta a la cocina: los platos pendientes siguen en la tele, y si la
// mesa pide algo más, /enviar limpia esta marca y vuelve a EN_COCINA (§7.1).
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { marcarPorCobrar } from '$lib/servidor/consultas';
import type { DatosMesaSola } from '$lib/tipos';
import { errorMesaNoExiste, manejar, numeroDeMesa } from '../../../_comun';

export const POST: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const numero = numeroDeMesa(params.numero);
		if (numero === null) return errorMesaNoExiste(ahora);

		const datos: DatosMesaSola = await marcarPorCobrar(db, numero, ahora);
		return ok(datos, ahora);
	});
