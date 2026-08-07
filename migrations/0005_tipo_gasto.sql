-- Clasificación contable editable en el producto y congelada en cada gasto.
-- Los registros anteriores toman el tipo de su producto cuando todavía existe;
-- los gastos libres o sin producto conservan el valor seguro VARIABLE.

ALTER TABLE productos_gasto
  ADD COLUMN tipo_gasto TEXT NOT NULL DEFAULT 'VARIABLE'
  CHECK (tipo_gasto IN ('FIJO', 'VARIABLE'));

ALTER TABLE gastos
  ADD COLUMN tipo_gasto TEXT NOT NULL DEFAULT 'VARIABLE'
  CHECK (tipo_gasto IN ('FIJO', 'VARIABLE'));

UPDATE productos_gasto
SET tipo_gasto = 'FIJO'
WHERE codigo = 'gas';

UPDATE gastos
SET tipo_gasto = COALESCE(
  (SELECT producto.tipo_gasto
   FROM productos_gasto AS producto
   WHERE producto.codigo = gastos.codigo_producto),
  'VARIABLE'
);
