-- Nexo Restaurant — 0008: categorías dinámicas y destino de cocina congelado

CREATE TABLE categorias_producto (
  codigo          TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 40),
  va_a_cocina     INTEGER NOT NULL CHECK (va_a_cocina IN (0,1)),
  orden           INTEGER NOT NULL,
  activo          INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_en       INTEGER NOT NULL,
  actualizado_en  INTEGER NOT NULL
);

CREATE INDEX ix_categorias_producto_lista
  ON categorias_producto(activo, orden, nombre);

INSERT INTO categorias_producto
  (codigo, nombre, va_a_cocina, orden, activo, creado_en, actualizado_en)
VALUES
  ('PLATO',   'Platos',    1, 1, 1, unixepoch()*1000, unixepoch()*1000),
  ('BEBIDA',  'Bebidas',   0, 2, 1, unixepoch()*1000, unixepoch()*1000),
  ('PORCION', 'Porciones', 1, 3, 1, unixepoch()*1000, unixepoch()*1000);

-- SQLite no permite quitar un CHECK: se reconstruye la tabla conservando
-- códigos, fotos, agotados y todas las marcas de tiempo.
CREATE TABLE productos_carta_nueva (
  codigo                TEXT PRIMARY KEY,
  carta_id              TEXT NOT NULL CHECK (carta_id IN ('TARDE','NOCHE','DOMINGOS')),
  tipo                  TEXT NOT NULL,
  nombre                TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 80),
  precio_centavos       INTEGER NOT NULL CHECK (precio_centavos >= 0),
  activo                INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_en             INTEGER NOT NULL,
  actualizado_en        INTEGER NOT NULL,
  foto_actualizada_en   INTEGER,
  agotado_desde         INTEGER,
  agotado_hasta         INTEGER
);

INSERT INTO productos_carta_nueva
  (codigo, carta_id, tipo, nombre, precio_centavos, activo, creado_en,
   actualizado_en, foto_actualizada_en, agotado_desde, agotado_hasta)
SELECT codigo, carta_id, tipo, nombre, precio_centavos, activo, creado_en,
       actualizado_en, foto_actualizada_en, agotado_desde, agotado_hasta
FROM productos_carta;

DROP TABLE productos_carta;
ALTER TABLE productos_carta_nueva RENAME TO productos_carta;

CREATE INDEX ix_productos_carta_lista
  ON productos_carta(carta_id, tipo, activo, nombre);

-- va_a_cocina se copia al crear el ítem. Desde ese momento el pedido no
-- depende de cambios posteriores en el catálogo de categorías.
CREATE TABLE items_nueva (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion_id       INTEGER NOT NULL REFERENCES sesiones_mesa(id),
  comanda_id      INTEGER REFERENCES comandas(id),
  tipo            TEXT    NOT NULL,
  va_a_cocina     INTEGER NOT NULL DEFAULT 1 CHECK (va_a_cocina IN (0,1)),
  carta_id        TEXT    NOT NULL CHECK (carta_id IN ('TARDE','NOCHE','DOMINGOS')),
  codigo          TEXT    NOT NULL,
  nombre          TEXT    NOT NULL,
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),
  cantidad        INTEGER NOT NULL CHECK (cantidad > 0 AND cantidad <= 99),
  nota            TEXT    NOT NULL DEFAULT '',
  estado          TEXT    NOT NULL CHECK (estado IN ('BORRADOR','PEDIDO','ENTREGADO')),
  editado         INTEGER NOT NULL DEFAULT 0,
  anulado         INTEGER NOT NULL DEFAULT 0,
  creado_en       INTEGER NOT NULL,
  enviado_en      INTEGER,
  entregado_en    INTEGER,
  editado_en      INTEGER,
  anulado_en      INTEGER,
  actualizado_en  INTEGER NOT NULL,

  CHECK (
    (estado =  'BORRADOR' AND comanda_id IS     NULL AND enviado_en IS     NULL) OR
    (estado <> 'BORRADOR' AND comanda_id IS NOT NULL AND enviado_en IS NOT NULL)
  ),
  CHECK (
    (estado =  'ENTREGADO' AND entregado_en IS NOT NULL) OR
    (estado <> 'ENTREGADO' AND entregado_en IS     NULL)
  ),
  CHECK (
    (anulado = 0 AND anulado_en IS     NULL) OR
    (anulado = 1 AND anulado_en IS NOT NULL AND estado = 'PEDIDO')
  ),
  CHECK ((editado = 0 AND editado_en IS NULL) OR (editado = 1 AND editado_en IS NOT NULL))
);

INSERT INTO items_nueva
  (id, sesion_id, comanda_id, tipo, va_a_cocina, carta_id, codigo, nombre,
   precio_centavos, cantidad, nota, estado, editado, anulado, creado_en,
   enviado_en, entregado_en, editado_en, anulado_en, actualizado_en)
SELECT id, sesion_id, comanda_id, tipo,
       CASE WHEN tipo = 'BEBIDA' THEN 0 ELSE 1 END,
       carta_id, codigo, nombre, precio_centavos, cantidad, nota, estado,
       editado, anulado, creado_en, enviado_en, entregado_en, editado_en,
       anulado_en, actualizado_en
FROM items;

DROP TABLE items;
ALTER TABLE items_nueva RENAME TO items;

CREATE INDEX ix_items_comanda ON items(comanda_id);
CREATE INDEX ix_items_sesion  ON items(sesion_id, estado);
CREATE INDEX ix_items_platos_pendientes
  ON items(comanda_id, enviado_en)
  WHERE estado = 'PEDIDO' AND va_a_cocina = 1 AND anulado = 0;
