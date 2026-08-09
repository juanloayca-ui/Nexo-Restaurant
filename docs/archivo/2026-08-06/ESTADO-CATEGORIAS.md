# Categorías configurables

## Implementado

- Migración `0008_categorias.sql` con `categorias_producto` y las categorías iniciales
  **Platos**, **Bebidas** y **Porciones**.
- `productos_carta.tipo` e `items.tipo` aceptan códigos dinámicos.
- Cada ítem congela `va_a_cocina`; la cocina nunca lo resuelve con un JOIN a la categoría.
- Endpoints `GET/POST /api/categorias` y `PATCH/DELETE /api/categorias/[codigo]`.
- `/carta` administra nombre, orden y destino de cocina, y usa las categorías en el
  selector de productos.
- `/mesa/N` muestra todos los grupos en orden sin añadir pasos al pedido.
- `/ventas` y el Excel desglosan una fila por categoría.
- Las fotos siguen siendo exclusivas de `PLATO`; Porciones no ofrece foto.

## Verificación del 6 de agosto de 2026

La migración se aplicó a una copia local y después se restauró la base original.

- Antes/después: 39 productos, 24 PLATO, 15 BEBIDA, 0 ítems; sin pérdida de filas.
- Prueba adicional con ítems históricos: sobrevivieron los IDs 224/225; PLATO recibió
  `va_a_cocina=1`, BEBIDA recibió `0`, las secuencias siguieron en 225/91 y no hubo
  violaciones de claves foráneas.
- `PRAGMA foreign_key_check`: limpio.
- El índice `ix_items_platos_pendientes` quedó filtrado por `va_a_cocina = 1`.
- Porción + plato + bebida: cocina mostró porción y plato, nunca la bebida.
- Al entregar el plato y dejar la porción, la mesa siguió `EN_COCINA`.
- Postre pedido con `va_a_cocina = 0` quedó fuera aun después de cambiar la categoría;
  un postre pedido después del cambio sí apareció.
- Borrar categoría con un producto devolvió el conteo; una vacía se borró; las tres
  iniciales quedaron protegidas.
- Venta de prueba: S/ 37.50 exactos, 5 unidades y desglose Platos S/ 16.00, Bebidas
  S/ 3.50, Porciones S/ 5.00 y Postres S/ 13.00.
- Cocina conservó su lista blanca: sin precios ni totales.
- `/`, `/mesa/3`, `/cocina`, `/carta`, `/ventas`, `/gastos`, `/gastos/panel` y
  `/gastos/productos` respondieron 200.
- `npm run revisar`: 0 errores, 0 advertencias. `npm run build`: correcto en ES2018.

Pendiente honesto: no se pudo hacer la inspección visual automatizada porque el navegador
integrado bloqueó `localhost` por política. La composición a 390×844 y la prueba manual
en dispositivo real siguen pendientes antes de publicar.

**No desplegado. La migración 0008 no se aplicó a producción.**
