// =====================================================================
//  src/lib/turno.ts — QUÉ CARTA TOCA AHORA MISMO
//
//  CONTRATO §3.15. Este archivo decide, a partir de un instante, cuál de
//  las tres cartas se le muestra al mesero. Es la lógica más delicada del
//  sistema: si se equivoca, el mesero abre la carta que no es y le vende
//  al cliente platos que la cocina no está preparando.
//
//  REGLA INVIOLABLE (CONTRATO §0.3): el servidor de Cloudflare corre en
//  UTC. Está PROHIBIDO usar getDay(), getHours(), getMinutes(), getDate(),
//  getMonth(), getFullYear() o toLocaleString() sin timeZone. Todo el día
//  y la hora salen de Intl.DateTimeFormat con timeZone 'America/Lima'.
//  Perú no tiene horario de verano: America/Lima es UTC-5 fijo todo el año.
//
//  La MISMA función corre en el servidor y en el navegador, para que el
//  celular del mesero y la base de datos nunca discrepen sobre qué día es.
// =====================================================================

import { ZONA_HORARIA, CORTE_JORNADA_HORAS } from './constantes';
import type { DiaLima, PartesLima, SugerenciaCarta, CartaId } from './tipos';

const FMT = new Intl.DateTimeFormat('es-PE', {
  timeZone: ZONA_HORARIA, weekday: 'long', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

const DIAS: readonly DiaLima[] = [
  'domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'
];

/** Marcas diacríticas combinantes: lo que deja atrás normalize('NFD'). */
const DIACRITICOS = /[\u0300-\u036f]/g;

/**
 * Partes crudas de un instante en Lima. No se exporta: se usa partesLima().
 *
 * Se apoya en formatToParts y no en format(), porque el texto que arma
 * format() cambia entre versiones de ICU (comas, la palabra "de", el uso
 * de mayuscula inicial) y parsearlo a mano seria fragil. formatToParts
 * devuelve las piezas sueltas y ya etiquetadas.
 */
function crudo(ms: number) {
  const p = Object.fromEntries(
    FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value])
  ) as Record<string, string>;

  const dia = p.weekday
    .toLowerCase()
    .normalize('NFD').replace(DIACRITICOS, '');   // 'miércoles' -> 'miercoles'
  if (!DIAS.includes(dia as DiaLima)) {
    throw new Error(`No pude reconocer el día de Lima: "${p.weekday}"`);
  }

  // hourCycle 'h23' devuelve 00..23, pero algunas versiones de ICU sueltan '24'
  // a medianoche y no siempre rellenan a dos dígitos. Se normaliza a mano.
  let hh = p.hour.padStart(2, '0');
  if (hh === '24') hh = '00';
  const mm = p.minute.padStart(2, '0');

  return {
    dia: dia as DiaLima,
    fecha_local: `${p.year}-${p.month.padStart(2, '0')}-${p.day.padStart(2, '0')}`,
    hora_local: `${hh}:${mm}`,
    minutos_del_dia: Number(hh) * 60 + Number(mm)
  };
}

/**
 * Descompone un epoch en milisegundos UTC en las partes de fecha y hora
 * de Lima: día de la semana, fecha de calendario, hora 'HH:MM', minutos
 * transcurridos del día y la JORNADA de servicio.
 *
 * La jornada se obtiene mirando el reloj de Lima seis horas antes
 * (CORTE_JORNADA_HORAS). Efecto: de 00:00 a 05:59 la jornada es la fecha
 * del día anterior, porque esa madrugada es la cola del turno noche que
 * empezó ayer. De 06:00 en adelante, jornada = fecha de calendario.
 *
 * La jornada SOLO sirve para dos cosas: agrupar ventas (CONTRATO §1.5) y
 * decidir hasta cuándo vale el cambio manual de carta (§3.15). NUNCA se usa
 * para elegir la carta: ahí manda el día de calendario.
 */
export function partesLima(ahoraMs: number): PartesLima {
  const hoy = crudo(ahoraMs);
  const jornada = crudo(ahoraMs - CORTE_JORNADA_HORAS * 60 * 60 * 1000).fecha_local;
  return { ...hoy, jornada_local: jornada };
}

const NOMBRE_CARTA: Record<CartaId, string> = {
  TARDE: 'Turno Tarde', NOCHE: 'Turno Noche', DOMINGOS: 'Domingos Criollos'
};

/**
 * Límites del turno tarde, en minutos transcurridos del día local de Lima.
 * Se dejan como constantes con nombre para que nadie tenga que contar con
 * los dedos qué significa 1139.
 */
const TARDE_DESDE = 11 * 60 + 30;   //  690 = 11:30
const TARDE_HASTA = 18 * 60 + 59;   // 1139 = 18:59

/**
 * Decide qué carta corresponde a un instante dado.
 *
 * ORDEN DE EVALUACIÓN, EXACTO (el día manda sobre la hora):
 *   1. domingo                    -> DOMINGOS   (día completo, no es un turno)
 *   2. sábado                     -> null + sin_servicio
 *   3. 11:30 a 18:59 (lun a vie)  -> TARDE
 *   4. todo lo demás              -> NOCHE      (19:00 a 11:29, cruza medianoche)
 *
 * PRUEBAS DE ESCRITORIO DE LOS BORDES (lunes a viernes, salvo donde se diga).
 * Cada línea es hora local de Lima -> minutos_del_dia -> carta esperada:
 *
 *   11:29  ->   689  -> NOCHE     (todavía no abre el turno tarde)
 *   11:30  ->   690  -> TARDE     (primer minuto del turno tarde)
 *   15:30  ->   930  -> TARDE     (cierra la cocina de tarde, la carta NO cambia:
 *                                  hay que poder cobrar las mesas que siguen ocupadas)
 *   18:59  ->  1139  -> TARDE     (último minuto del turno tarde)
 *   19:00  ->  1140  -> NOCHE     (arranca el turno noche)
 *   22:30  ->  1350  -> NOCHE     (cierra la cocina de noche, la carta NO cambia)
 *   23:59  ->  1439  -> NOCHE
 *   00:00  ->     0  -> NOCHE     (el turno noche cruza medianoche sin cortarse)
 *   03:00  ->   180  -> NOCHE
 *   06:00  ->   360  -> NOCHE     (aquí cambia la JORNADA, no la carta)
 *   sábado, cualquier hora        -> carta_id null, sin_servicio true
 *   domingo 21:00 ->  1260        -> DOMINGOS   (los domingos NO hay turno noche;
 *                                                el día gana sobre la hora)
 *   domingo 00:00 ->     0        -> DOMINGOS
 *   domingo 09:00 ->   540        -> DOMINGOS
 *
 * BORDES AMBIGUOS EN LA ESPECIFICACIÓN, RESUELTOS AQUÍ (y por qué):
 *
 * a) Lunes a viernes de 00:00 a 11:29 la sugerencia es NOCHE, aunque el
 *    local abra recién a las 11:30 con la carta de tarde. Un lunes 10:00
 *    el mesero verá "Turno Noche". Se respeta porque es exactamente lo que
 *    mandan la tabla de la especificación y el CONTRATO §3.15, y porque la
 *    madrugada de martes a sábado SÍ es la cola real del turno noche
 *    anterior. La media mañana no tiene servicio, así que el costo es cero;
 *    y si alguien tuviera que cobrar algo a esa hora, el botón discreto
 *    "Cambiar carta" lo resuelve en un toque. Cambiarlo por mi cuenta
 *    rompería el contrato que los demás módulos ya dan por cierto.
 *
 * b) Domingo de madrugada: si un sábado se abrió por evento y la mesa sigue
 *    ocupada pasada la medianoche, a las 00:00 la sugerencia salta de
 *    "sin servicio" a DOMINGOS. Y a las 00:00 del sábado, después del
 *    servicio de viernes noche, salta a "sin servicio". En los dos casos la
 *    mesa abierta NO queda trabada: entregar, editar, anular, cobrar y
 *    liberar no consultan esta función (CONTRATO §3). sin_servicio solo
 *    condiciona AGREGAR items, y para eso el cambio manual de carta sigue
 *    vigente porque se ancla a la jornada, que corta a las 06:00 y no a
 *    medianoche.
 *
 * c) El sábado devuelve carta_id null a propósito, y no una carta cualquiera.
 *    Devolver TARDE "por si acaso" haría que un sábado se pudieran vender
 *    platos sin que nadie note que el local no debería estar atendiendo.
 *    Null obliga a una elección consciente del mesero, que es lo seguro.
 */
export function sugerirCarta(ahoraMs: number): SugerenciaCarta {
  const p = partesLima(ahoraMs);
  let carta_id: CartaId | null;
  let sin_servicio = false;

  if (p.dia === 'domingo') {
    carta_id = 'DOMINGOS';                      // el día manda sobre la hora
  } else if (p.dia === 'sabado') {
    carta_id = null; sin_servicio = true;       // no se atiende
  } else if (p.minutos_del_dia >= TARDE_DESDE && p.minutos_del_dia <= TARDE_HASTA) {
    carta_id = 'TARDE';                         // 11:30 - 18:59
  } else {
    carta_id = 'NOCHE';                         // 19:00 - 11:29, cruza medianoche
  }

  const motivo = sin_servicio
    ? `Hoy no hay servicio (${p.dia}, ${p.hora_local})`
    : `${NOMBRE_CARTA[carta_id as CartaId]} (${p.dia}, ${p.hora_local})`;

  return { carta_id, sin_servicio, dia: p.dia, hora_local: p.hora_local,
           fecha_local: p.fecha_local, jornada_local: p.jornada_local, motivo };
}

// ---------------------------------------------------------------------
// FORMATO PARA MOSTRAR EN PANTALLA
// Siempre en hora de Lima, nunca en la del aparato: la smart TV de la
// cocina puede tener el reloj mal y nadie lo va a corregir.
// ---------------------------------------------------------------------

/**
 * Hora local de Lima lista para pintar: 'HH:MM' en 24 horas.
 * Es la que va grande en la cabecera de la tele (CONTRATO §3.13) y la que
 * acompaña a cada comanda.
 */
export function horaLima(ahoraMs: number): string {
  return crudo(ahoraMs).hora_local;
}

/**
 * Día, fecha y hora de Lima en una sola línea, para cabeceras y avisos.
 * Ejemplo: 'martes 04/08/2026 · 13:05'
 */
export function fechaHoraLima(ahoraMs: number): string {
  const p = crudo(ahoraMs);
  const [anio, mes, dia] = p.fecha_local.split('-');
  return `${p.dia} ${dia}/${mes}/${anio} · ${p.hora_local}`;
}
