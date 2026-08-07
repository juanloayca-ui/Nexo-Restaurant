-- Módulo independiente de egresos. No modifica ninguna tabla existente.

CREATE TABLE productos_gasto (
  codigo         TEXT PRIMARY KEY,
  nombre         TEXT NOT NULL COLLATE NOCASE,
  emoji          TEXT NOT NULL,
  categoria      TEXT NOT NULL,
  unidad         TEXT NOT NULL,
  activo         INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  orden          INTEGER NOT NULL,
  creado_en      INTEGER NOT NULL,
  actualizado_en INTEGER NOT NULL
);

CREATE UNIQUE INDEX ux_productos_gasto_nombre
  ON productos_gasto(nombre COLLATE NOCASE);
CREATE INDEX ix_productos_gasto_activos
  ON productos_gasto(activo, orden, nombre);

CREATE TABLE gastos (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_producto   TEXT REFERENCES productos_gasto(codigo) ON DELETE SET NULL,
  nombre            TEXT NOT NULL,
  categoria         TEXT NOT NULL,
  cantidad          REAL NOT NULL CHECK (cantidad > 0),
  unidad            TEXT NOT NULL,
  monto_centavos    INTEGER NOT NULL CHECK (monto_centavos > 0),
  trabajador        TEXT NOT NULL,
  observacion       TEXT NOT NULL DEFAULT '',
  creado_en         INTEGER NOT NULL,
  fecha_local       TEXT NOT NULL,
  hora_local        TEXT NOT NULL,
  jornada_local     TEXT NOT NULL
);

CREATE INDEX ix_gastos_jornada ON gastos(jornada_local);
CREATE INDEX ix_gastos_producto ON gastos(codigo_producto);

INSERT INTO productos_gasto
  (codigo, nombre, emoji, categoria, unidad, activo, orden, creado_en, actualizado_en)
VALUES
  ('aceite',       'Aceite',       '🫒', 'Insumos',  'Litros', 1,  1, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('atun',         'Atún',         '🐟', 'Insumos',  'Unidad', 1,  2, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('pollo',        'Pollo',        '🍗', 'Carnes',   'Kg',     1,  3, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('carne',        'Carne',        '🥩', 'Carnes',   'Kg',     1,  4, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('verduras',     'Verduras',     '🥬', 'Verduras', 'Kg',     1,  5, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('arroz',        'Arroz',        '🍚', 'Insumos',  'Kg',     1,  6, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('gaseosas',     'Gaseosas',     '🥤', 'Bebidas',  'Unidad', 1,  7, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('gas',          'Gas',          '🔥', 'Servicios','Balón',  1,  8, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('condimentos',  'Condimentos',  '🧂', 'Insumos',  'Unidad', 1,  9, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('otros',        'Otros',        '➕', 'Otros',    'Unidad', 1, 10, CAST(strftime('%s','now') AS INTEGER) * 1000, CAST(strftime('%s','now') AS INTEGER) * 1000);
