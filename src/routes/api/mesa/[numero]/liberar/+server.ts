// =====================================================================
// POST /api/mesa/[numero]/liberar — soltar una mesa abierta por error
// (CONTRATO §3.12)
//
// Abrir la mesa equivocada es el error más común del turno. Sin este
// endpoint solo quedaban dos salidas malas: dejar la mesa ocupada por un
// fantasma, o archivar una venta de S/ 0.00 que ensucia el histórico.
//
// Solo se permite si la sesión NO tiene consumo real: nada enviado que no
// esté anulado. Si ya consumió, se cobra: 409 MESA_CON_CONSUMO.
//
// EL CASO QUE ANTES DEJABA LA MESA TRABADA PARA SIEMPRE: mesa que pidió un
// cuy, se envió, se acabó y se anuló. `cobrar` la rechazaba (no hay consumo)
// y `liberar` también (contaba el anulado como consumo). Ahora `liberar` la
// suelta: la sesión no se puede borrar porque tiene un item con valor
// histórico (§1.1), así que se archiva en cero — el plato caído sigue
// contando en el historial y la mesa queda libre.
//
// La otra trampa, la que reventaba con FOREIGN KEY: un envío que se cortó a
// medio camino deja una comanda sin items. Borrar la sesión rompía la clave
// foránea de `comandas.sesion_id` y tumbaba el batch entero, dejando la mesa
// ocupada sin ninguna salida. La sentencia de borrado de consultas.ts
// comprueba `comandas` además de `items`, y en ese caso cierra por el otro
// camino en vez de reventar.
//
// Idempotente: si la mesa ya estaba libre, responde 200 sin hacer nada.
//
// EL SQL VIVE EN src/lib/servidor/consultas.ts, no aquí (§6).
// =====================================================================

import type { RequestHandler } from './$types';
import { ok } from '$lib/servidor/respuesta';
import { liberarMesa } from '$lib/servidor/consultas';
import type { DatosMesaSola } from '$lib/tipos';
import { errorMesaNoExiste, manejar, numeroDeMesa } from '../../../_comun';

export const POST: RequestHandler = ({ platform, params }) =>
	manejar(platform, async (db, ahora) => {
		const numero = numeroDeMesa(params.numero);
		if (numero === null) return errorMesaNoExiste(ahora);

		const datos: DatosMesaSola = await liberarMesa(db, numero, ahora);
		return ok(datos, ahora);
	});
