-- Nexo Restaurant — 0007: agotado temporal con restauración calculada

ALTER TABLE productos_carta ADD COLUMN agotado_desde INTEGER;
ALTER TABLE productos_carta ADD COLUMN agotado_hasta INTEGER;

CREATE TABLE historial_disponibilidad (
  id                          INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_producto             TEXT NOT NULL,
  nombre                      TEXT NOT NULL,
  accion                      TEXT NOT NULL
                              CHECK (accion IN ('AGOTADO','RESTAURADO_A_MANO')),
  ocurrido_en                 INTEGER NOT NULL,
  restauracion_programada_en  INTEGER,
  fecha_local                 TEXT NOT NULL,
  hora_local                  TEXT NOT NULL,
  jornada_local               TEXT NOT NULL
);

CREATE INDEX ix_historial_disp_producto
  ON historial_disponibilidad(codigo_producto, ocurrido_en);
