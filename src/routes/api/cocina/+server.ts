// =====================================================================
// GET /api/cocina — lectura de la tele (CONTRATO §3.13)
//
// SOLO LECTURA. La cocina no tiene un solo botón.
// La tele lo sondea cada REFRESCO_COCINA_MS (3 segundos), ocho horas
// seguidas: la respuesta tiene que ser compacta y no cachearse en ningún
// punto del camino.
//
// TRES COSAS QUE NUNCA PUEDEN SALIR POR AQUÍ:
//   - precios ni totales, ni siquiera como campo que la interfaz no dibuje;
//   - productos que no van a cocina (el JOIN filtra `i.va_a_cocina = 1`);
//   - cualquier cosa que permita deducir la cuenta de una mesa.
//
// Por eso los DTO se vuelven a armar campo por campo más abajo en vez de
// reenviar lo que llegue de la capa de consultas. Es una lista blanca: si
// mañana alguien agrega una columna de precio a ese SELECT por descuido,
// aquí se queda fuera igual. Cuesta veinte líneas y cierra la fuga para
// siempre; el CONTRATO §9 pide "cero precios en cualquier respuesta de
// /cocina" y esta es la única forma de garantizarlo sin depender de que
// nadie se equivoque nunca.
//
// `hora_local` de nivel superior es el reloj del servidor pintado grande en
// la cabecera: si se congela, el personal ve al toque que la pantalla se
// quedó pegada (riesgo declarado en la especificación).
// =====================================================================

import type { RequestHandler } from './$types';
import { leerCocina } from '$lib/servidor/consultas';
import { partesLima } from '$lib/turno';
import type { ComandaCocinaDTO, DatosCocina, ItemCocinaDTO } from '$lib/tipos';
import { manejar } from '../_comun';
import { ok, reforzarNoCache } from '$lib/servidor/respuesta';

export const GET: RequestHandler = ({ platform }) =>
	manejar(platform, async (db, ahora) => {
		const comandas: ComandaCocinaDTO[] = (await leerCocina(db, ahora)).map((comanda) => {
			const items: ItemCocinaDTO[] = comanda.items.map((item) => ({
				id: item.id,
				codigo: item.codigo,
				foto_actualizada_en: item.foto_actualizada_en,
				nombre: item.nombre,
				cantidad: item.cantidad,
				nota: item.nota,
				editado: item.editado,
				entregado: item.entregado,
				anulado: item.anulado
			}));
			return {
				id: comanda.id,
				mesa_numero: comanda.mesa_numero,
				enviada_en: comanda.enviada_en,
				hora_local: comanda.hora_local,
				minutos: comanda.minutos,
				edad: comanda.edad,
				items
			};
		});

		const datos: DatosCocina = { comandas, hora_local: partesLima(ahora).hora_local };
		return reforzarNoCache(ok(datos, ahora));
	});
