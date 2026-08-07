// =====================================================================
// src/lib/tiempo.ts — CONTRATO §7.2.
//
// Minutos transcurridos y antigüedad de una comanda. Se implementan UNA
// sola vez y las usan servidor y navegador: si dos módulos las calcularan
// distinto, la tele pintaría una tarjeta de ámbar mientras el celular la
// muestra verde, y nadie sabría cuál creer.
//
// OJO: aquí no se toca el calendario. Estas funciones solo restan epochs
// en milisegundos UTC, que es aritmética pura y no depende de zona
// horaria. Todo lo que sea día u hora de Lima vive en turno.ts, detrás de
// Intl.DateTimeFormat (§0.3).
//
// Los minutos SIEMPRE se calculan contra el `ahora_ms` del SERVIDOR, nunca
// contra el Date.now() pelado del navegador: la smart TV de la cocina
// puede tener la hora mal y las tarjetas saldrían con la edad equivocada.
// =====================================================================

import { MINUTOS_AMBAR, MINUTOS_ROJO, MINUTOS_OLVIDO } from './constantes';
import type { EdadComanda } from './tipos';

/**
 * Minutos enteros transcurridos entre dos instantes.
 * Se topa en 0: si el reloj del navegador va adelantado, un pedido recién
 * entrado no puede mostrar minutos negativos.
 */
export const minutosDesde = (desdeMs: number, ahoraMs: number): number =>
	Math.max(0, Math.floor((ahoraMs - desdeMs) / 60_000));

/** Antigüedad de una comanda: verde 0–9 min, ámbar 10–19 min, rojo 20+ min. */
export function edadComanda(minutos: number): EdadComanda {
	if (minutos >= MINUTOS_ROJO) return 'ROJO'; // 20+
	if (minutos >= MINUTOS_AMBAR) return 'AMBAR'; // 10..19
	return 'VERDE'; // 0..9
}

/**
 * Aviso de olvido al mesero: MÁS de 15 minutos sin marcar entregado, no 15
 * exactos. A los 15:00 clavados todavía no parpadea; a los 15:01 sí.
 */
export const hayOlvido = (enviadoEnMs: number, ahoraMs: number): boolean =>
	minutosDesde(enviadoEnMs, ahoraMs) > MINUTOS_OLVIDO;
