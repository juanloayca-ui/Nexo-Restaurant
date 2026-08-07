-- Versión de la foto de cada plato para que la cocina cambie únicamente
-- la URL de la imagen modificada. Epoch en milisegundos UTC; NULL significa
-- que nunca se ha subido ni borrado una foto desde esta versión del sistema.

ALTER TABLE productos_carta
  ADD COLUMN foto_actualizada_en INTEGER;
