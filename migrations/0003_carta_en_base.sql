-- =====================================================================
-- Nexo Restaurant — 0003: editable menu
--
-- Products live in D1 so deployments can manage their own menu without
-- changing source code. This public migration intentionally contains no
-- menu, pricing, or restaurant-specific seed data.
-- =====================================================================

CREATE TABLE productos_carta (
  codigo            TEXT PRIMARY KEY,
  carta_id          TEXT NOT NULL CHECK (carta_id IN ('TARDE','NOCHE','DOMINGOS')),
  tipo              TEXT NOT NULL CHECK (tipo IN ('PLATO','BEBIDA')),
  nombre            TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 80),
  precio_centavos   INTEGER NOT NULL CHECK (precio_centavos >= 0),
  activo            INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_en         INTEGER NOT NULL,
  actualizado_en    INTEGER NOT NULL
);

CREATE INDEX ix_productos_carta_lista
  ON productos_carta(carta_id, tipo, activo, nombre);
