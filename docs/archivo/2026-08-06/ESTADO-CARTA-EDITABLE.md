# Estado — Carta editable

Fecha: 5 de agosto de 2026.

## Qué quedó hecho

- La carta ya no depende de editar código. Los 39 productos iniciales viven en la base D1.
- Desde el salón aparece **“Editar carta”**.
- La pantalla agrupa productos por Tarde, Noche y Domingos, y separa Platos de Bebidas.
- Se puede agregar, editar y borrar un producto.
- **Disponible / No disponible** cambia con un solo toque.
- Un producto no disponible desaparece de la carta del mesero y la API también impide pedirlo.
- Cambiar o borrar un producto no modifica pedidos ni ventas anteriores.
- El código estable del producto no cambia cuando se edita su nombre.

## Cómo se comprobó

- Se agregó un producto de prueba desde el celular simulado y apareció sin recargar la página.
- Se desactivó con un toque y el servidor rechazó pedirlo con el mensaje correcto.
- Se reactivó, se pidió en una mesa y se envió a cocina.
- Se borró del catálogo mientras el pedido existía: siguió visible en la mesa y en cocina.
- Se cobró la mesa después de borrarlo: la venta conservó nombre, precio y total correctos.
- Se comprobó que cambiar S/22 por S/23 no alteró un item creado con el precio anterior.
- `npm run revisar` terminó con 0 errores y 0 advertencias.
- `npm run build` terminó correctamente.
- La base local quedó con 11 mesas, 39 productos y sin sesiones, comandas ni items de prueba.

## Qué falta

- **Ya está publicado en producción.** La migración `0003_carta_en_base.sql` está aplicada
  en la D1 real y `https://tu-proyecto.pages.dev/carta` responde (verificado el 6 de
  agosto de 2026; la base remota tiene los 39 productos).
- Falta que el administrador confirme que los 39 nombres y precios son los reales del restaurante.

## Qué debe revisar el administrador

1. Que los 39 productos y precios iniciales sean los reales del restaurante.
2. Que los botones se sientan cómodos en un celular de mesero real.
3. Que entiende la diferencia entre desactivar y borrar:
   - desactivar permite volver a habilitar el producto;
   - borrar lo quita del catálogo, pero no borra ventas anteriores.
4. Que desea publicar la etapa. No ejecutar la migración remota ni desplegar antes de esa decisión.
