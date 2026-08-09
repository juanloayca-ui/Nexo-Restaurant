# “Se acabó” temporal

## Estado actual

La función está implementada en dos lugares:

- En `/carta`, el administrador puede marcar **Se acabó** o **Ya llegó**.
- En `/mesa/N`, el mesero mantiene presionado un producto durante unos 600 ms y confirma
  la misma acción. Un toque corto sigue agregando el producto normalmente.

Un producto agotado **no desaparece** del celular: queda tachado, atenuado y con la marca
**Se acabó**. Así el mesero puede explicar que existe pero falta temporalmente. Mientras
está agotado no se puede agregar; mantenerlo presionado abre la restauración.

La otra pestaña o el celular de otro mesero recibe el cambio cuando corre el sondeo de
mesa que ya existía (5 segundos). La carta se refresca dentro de ese mismo ciclo; no se
creó otro temporizador ni se usa `setInterval`.

## Restauración calculada

La marca guarda `agotado_desde` y `agotado_hasta`. El regreso no ejecuta un cron ni una
tarea programada: cada lectura compara `agotado_hasta` con el único reloj del servidor.
Si la hora ya pasó, el producto se considera disponible. **Se acabó** dura 3 horas;
repetirlo reinicia el plazo. **Ya llegó** restaura antes y deja historial.

## Regla que no se puede romper

Agotar un producto solo afecta pedidos nuevos. Los ítems ya creados conservan nombre,
precio, categoría y `va_a_cocina`, y siguen su edición, cocina, entrega y cobro normales.

## Verificación del 6 de agosto de 2026

- Producto ya pedido y visible en cocina → se marcó agotado → siguió en cocina.
- Nuevo intento de pedirlo → rechazado con `PRODUCTO_NO_EN_CARTA`.
- La carta normal lo siguió devolviendo con `agotado: true`.
- Restauración manual → volvió a estar disponible.
- `npm run revisar`: 0 errores, 0 advertencias.
- `npm run build`: correcto, target ES2018 conservado.

Pendiente honesto: el control integrado del navegador bloqueó por política el acceso a
`http://localhost:5173`. No se pudo certificar automáticamente la prueba visual de dos
pestañas a 390×844, el gesto de desplazamiento ni el menú contextual. Debe comprobarse
manualmente antes de publicar.

**No desplegado.**
