-- =====================================================================
-- Nexo Restaurant — esquema D1 (SQLite)
-- Todos los tiempos son enteros: epoch en MILISEGUNDOS UTC.
-- Todo el dinero es entero: CÉNTIMOS de sol (S/ 18.50 -> 1850).
--
-- Se aplica con:
--   npm run db:migrate:local
--   npm run base:remota   (idem con --remote)
--
-- Este archivo es la ÚNICA fuente de verdad del esquema. Es idempotente en
-- lo que toca a datos (las 11 mesas entran con INSERT OR IGNORE), así que
-- reaplicarlo sobre una base ya sembrada no duplica nada.
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- MESAS: catálogo fijo del salón. No se crean ni borran desde la app.
-- ---------------------------------------------------------------------
CREATE TABLE mesas (
  numero  INTEGER PRIMARY KEY,               -- 1..11, el número pintado en la mesa
  sillas  INTEGER NOT NULL                   -- capacidad física
);

-- OR IGNORE: la migración es idempotente si se reaplica sobre una base ya sembrada.
INSERT OR IGNORE INTO mesas (numero, sillas) VALUES
  (1,4),(2,4),(3,4),(4,4),(5,4),(6,4),(7,4),(8,4),(9,4),(10,4),(11,4);

-- ---------------------------------------------------------------------
-- SESIONES DE MESA: una ocupación de LIBRE a LIBRE.
-- Se abre cuando el mesero agrega el primer item a una mesa vacía.
-- Se cierra al cobrar. La rotación se mide con cerrada_en - abierta_en.
-- Cuando cerrada_en NO es NULL, esta fila ES la cabecera de una venta.
-- ---------------------------------------------------------------------
CREATE TABLE sesiones_mesa (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  mesa_numero        INTEGER NOT NULL REFERENCES mesas(numero),
  abierta_en         INTEGER NOT NULL,       -- primer item agregado (inicio de rotación)
  primera_comanda_en INTEGER,                -- primer envío a cocina (NULL si aún no envía)
  por_cobrar_en      INTEGER,                -- el mesero tocó "Pidieron la cuenta" (manual)
  cerrada_en         INTEGER,                -- cobro confirmado; NULL = sesión abierta
  comensales         INTEGER,                -- estimado, opcional; NULL si no se anotó
  total_centavos     INTEGER NOT NULL DEFAULT 0,  -- total congelado al cobrar
  fecha_local        TEXT,                   -- 'YYYY-MM-DD' calendario Lima, al cerrar
  hora_local         TEXT,                   -- 'HH:MM' en America/Lima, al cerrar
  jornada_local      TEXT,                   -- día de SERVICIO al que pertenece la venta
                                             -- (00:00-05:59 cuenta al día anterior)
  rotacion_ms        INTEGER,                -- cerrada_en - abierta_en, congelado al cerrar
  actualizado_en     INTEGER NOT NULL,
  CHECK (cerrada_en IS NULL OR cerrada_en >= abierta_en),
  -- Una sesión cerrada tiene SIEMPRE su cabecera de venta completa.
  CHECK (
    (cerrada_en IS     NULL AND fecha_local IS     NULL AND hora_local IS     NULL
                            AND jornada_local IS   NULL AND rotacion_ms IS    NULL) OR
    (cerrada_en IS NOT NULL AND fecha_local IS NOT NULL AND hora_local IS NOT NULL
                            AND jornada_local IS NOT NULL AND rotacion_ms IS NOT NULL)
  )
);

-- Regla de oro: como máximo UNA sesión abierta por mesa.
-- El índice único parcial hace imposible el estado inconsistente.
CREATE UNIQUE INDEX ux_sesiones_abierta_por_mesa
  ON sesiones_mesa(mesa_numero) WHERE cerrada_en IS NULL;

-- Consulta caliente del salón: traer las sesiones abiertas.
CREATE INDEX ix_sesiones_abiertas ON sesiones_mesa(mesa_numero) WHERE cerrada_en IS NULL;

-- Consulta de archivo de ventas: por jornada de servicio y por fecha de calendario.
CREATE INDEX ix_sesiones_jornada ON sesiones_mesa(jornada_local);
CREATE INDEX ix_sesiones_fecha   ON sesiones_mesa(fecha_local);

-- ---------------------------------------------------------------------
-- COMANDAS: un envío a cocina. UNA comanda = UNA tarjeta en la tele.
-- enviada_en NUNCA se modifica: editar un plato no reinicia el contador
-- ni reordena la tarjeta. No existe ningún UPDATE de esta columna en todo
-- el repositorio; si aparece uno, es un bug.
-- completada_en se recalcula cada vez que cambia el estado de un item:
--   NULL  = todavía hay platos vivos en PEDIDO -> la tarjeta se ve en la tele
--   valor = todos los platos entregados o anulados -> la tarjeta desaparece sola
-- Una comanda que solo lleva bebidas nace ya completada: la cocina nunca la ve.
-- OJO: se llama completada_en y NO cerrada_en, para no confundirla con
-- sesiones_mesa.cerrada_en, que significa otra cosa (venta cobrada).
-- ---------------------------------------------------------------------
CREATE TABLE comandas (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion_id      INTEGER NOT NULL REFERENCES sesiones_mesa(id),
  mesa_numero    INTEGER NOT NULL,           -- desnormalizado a propósito: la consulta
                                             -- de cocina corre cada 3 s y evita un JOIN
  enviada_en     INTEGER NOT NULL,           -- INMUTABLE
  completada_en  INTEGER,                    -- todos sus PLATOS entregados o anulados
  actualizado_en INTEGER NOT NULL
);

-- Consulta caliente de la tele (cada 3 segundos): comandas vivas, más viejas primero.
CREATE INDEX ix_comandas_vivas  ON comandas(enviada_en) WHERE completada_en IS NULL;
CREATE INDEX ix_comandas_sesion ON comandas(sesion_id);

-- ---------------------------------------------------------------------
-- ITEMS: cada renglón pedido, sea plato o bebida.
-- BORRADOR = agregado en el celular pero todavía NO enviado a cocina.
-- El precio y el nombre se congelan al crear el item: si mañana cambia
-- la carta, las ventas viejas no se alteran.
-- anulado = se envió a cocina pero no se va a preparar (se acabó el cuy,
-- el cliente se arrepintió). No suma a la cuenta, no retiene la tarjeta.
-- ---------------------------------------------------------------------
CREATE TABLE items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion_id       INTEGER NOT NULL REFERENCES sesiones_mesa(id),
  comanda_id      INTEGER REFERENCES comandas(id),   -- NULL mientras sea BORRADOR
  tipo            TEXT    NOT NULL CHECK (tipo IN ('PLATO','BEBIDA')),
  carta_id        TEXT    NOT NULL CHECK (carta_id IN ('TARDE','NOCHE','DOMINGOS')),
  codigo          TEXT    NOT NULL,          -- código del producto en carta.ts
  nombre          TEXT    NOT NULL,          -- nombre congelado al momento de pedir
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),  -- precio unitario congelado
  cantidad        INTEGER NOT NULL CHECK (cantidad > 0 AND cantidad <= 99),
  nota            TEXT    NOT NULL DEFAULT '',  -- "sin ají", "ají aparte", texto libre...
  estado          TEXT    NOT NULL CHECK (estado IN ('BORRADOR','PEDIDO','ENTREGADO')),
  editado         INTEGER NOT NULL DEFAULT 0,   -- 1 = se modificó después de enviarse
  anulado         INTEGER NOT NULL DEFAULT 0,   -- 1 = no se va a preparar ni se cobra
  creado_en       INTEGER NOT NULL,
  enviado_en      INTEGER,                   -- momento del envío a cocina
  entregado_en    INTEGER,                   -- momento en que el mesero lo marcó entregado
  editado_en      INTEGER,                   -- última edición posterior al envío
  anulado_en      INTEGER,                   -- momento de la anulación
  actualizado_en  INTEGER NOT NULL,

  -- Un item es BORRADOR o pertenece a una comanda. Nunca ambas, nunca ninguna.
  CHECK (
    (estado =  'BORRADOR' AND comanda_id IS     NULL AND enviado_en IS     NULL) OR
    (estado <> 'BORRADOR' AND comanda_id IS NOT NULL AND enviado_en IS NOT NULL)
  ),
  -- entregado_en existe si y solo si el item está ENTREGADO.
  CHECK (
    (estado =  'ENTREGADO' AND entregado_en IS NOT NULL) OR
    (estado <> 'ENTREGADO' AND entregado_en IS     NULL)
  ),
  -- Solo se anula lo que ya se envió y todavía no se entregó.
  CHECK (
    (anulado = 0 AND anulado_en IS     NULL) OR
    (anulado = 1 AND anulado_en IS NOT NULL AND estado = 'PEDIDO')
  ),
  -- editado_en existe si y solo si editado = 1.
  CHECK ((editado = 0 AND editado_en IS NULL) OR (editado = 1 AND editado_en IS NOT NULL))
);

-- Tarjeta de cocina: traer los platos de las comandas vivas.
CREATE INDEX ix_items_comanda ON items(comanda_id);

-- Vista de mesa y cálculo de estado/total de la sesión.
CREATE INDEX ix_items_sesion  ON items(sesion_id, estado);

-- Índice parcial para "¿esta comanda todavía tiene platos vivos pendientes?"
-- y para el aviso de olvido a los 15 minutos.
CREATE INDEX ix_items_platos_pendientes
  ON items(comanda_id, enviado_en)
  WHERE estado = 'PEDIDO' AND tipo = 'PLATO' AND anulado = 0;
