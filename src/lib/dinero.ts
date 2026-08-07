// =====================================================================
// src/lib/dinero.ts — CONTRATO §7.3.
//
// Todo el dinero del sistema es un ENTERO en CÉNTIMOS de sol
// (S/ 18.50 se guarda como 1850). Prohibido REAL/float para dinero (§0.6):
// 0.1 + 0.2 no da 0.3 en coma flotante, y una cuenta de restaurante que
// no cuadra por un céntimo es una discusión con el cliente.
//
// `aCentavos` se usa SOLO al normalizar carta.ts (§7.3). En ningún otro
// lugar del sistema existe un número con decimales que represente dinero.
// =====================================================================

/** 18.5 (soles, como los escribe el cliente en carta.ts) -> 1850 (céntimos). */
export const aCentavos = (soles: number): number => Math.round(soles * 100);

/** 1850 -> 'S/ 18.50'. Siempre dos decimales, nunca 'S/ 18.5'. */
export const formatearSoles = (centavos: number): string => `S/ ${(centavos / 100).toFixed(2)}`;
