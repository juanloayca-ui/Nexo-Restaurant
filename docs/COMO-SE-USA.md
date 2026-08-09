# Cómo se usa — Sabores Andinos

## Meseros

### Tomar un pedido

1. Abrir la dirección principal.
2. Tocar la mesa.
3. Tocar los productos; cada toque agrega una unidad.
4. Ajustar cantidad o indicación si hace falta.
5. Tocar **Enviar a cocina**.

Las bebidas suman a la cuenta, pero no aparecen en la TV. Se pueden hacer nuevos envíos
para la misma mesa.

### Después de enviar

- **Entregado:** tocarlo cuando el producto ya llegó a la mesa.
- **Editar:** ajustar cantidad o nota; cocina verá `(editado)` sin reiniciar el tiempo.
- **Anular:** usarlo para un producto enviado que ya no se servirá. Al confirmarlo,
  desaparece del celular y de cocina, pero queda guardado en el historial.
- **Pidieron la cuenta:** marca la mesa como por cobrar.
- **Cobrar:** guarda la venta y libera la mesa.
- **Cancelar pedido:** elimina una mesa abierta por error; usar con cuidado.

### Cuando un producto se acaba

Mantener presionado el producto unos 600 ms y confirmar **Se acabó**. Queda visible,
tachado y bloqueado para todos. Vuelve solo después de tres horas.

Si llega antes, mantenerlo presionado y confirmar **Ya llegó**. Esta función no altera
pedidos que ya existían.

**No disponible** es diferente: se administra desde `/carta`, oculta el producto y no
vence automáticamente.

## Cocina

Abrir `https://tu-proyecto.pages.dev/cocina`.

Cada tarjeta muestra mesa, tiempo, cantidad, platos o porciones y notas. No muestra
bebidas, precios ni totales.

Todas las comandas activas se mantienen juntas en el tablero. La pantalla no cambia de
página ni rota pedidos automáticamente; hasta diez se muestran simultáneamente.

- Verde: 0 a 9 minutos.
- Ámbar: 10 a 19 minutos.
- Rojo: 20 minutos o más.

Con las flechas se mueve el foco. Con OK o clic se marca **Salió de cocina**. Durante
unos seis segundos se puede deshacer. Esta acción significa que terminó en cocina; el
mesero todavía debe marcar **Entregado** cuando lo deje en la mesa.

El reloj superior viene del servidor. Si deja de avanzar, revisar conexión o recargar.

## Dueño o administrador

### Carta, categorías y fotos

En `/carta` se puede:

- crear, editar, ocultar o borrar productos;
- cambiar nombre, precio, turno y categoría;
- marcar **Se acabó** o **Ya llegó**;
- crear y ordenar categorías y decidir si van a cocina;
- tomar, elegir, reemplazar o quitar fotos de platos.

Cambiar el catálogo no modifica pedidos ni ventas anteriores. Las fotos siguen almacenadas
y se pueden administrar sin volver a desplegar, pero la pantalla de cocina actual no las
muestra: usa ese espacio para cantidades, nombres y observaciones.

### Ventas

En `/ventas` se consultan totales, pedidos, ticket promedio, ranking, tiempos de cocina y
rotación de mesas. Los filtros trabajan por jornada y turno. **Exportar reporte** genera
un Excel.

### Gastos

- `/gastos`: registrar una compra.
- `/gastos/panel`: revisar indicadores, filtros y Excel.
- `/gastos/productos`: administrar productos y clasificarlos como fijos o variables.

La selección de trabajador es una declaración, no una autenticación.

## Direcciones

- Salón: `https://tu-proyecto.pages.dev`
- Cocina: `https://tu-proyecto.pages.dev/cocina`
- Carta: `https://tu-proyecto.pages.dev/carta`
- Ventas: `https://tu-proyecto.pages.dev/ventas`
- Gastos: `https://tu-proyecto.pages.dev/gastos`

No hay contraseña. No compartir estas direcciones fuera del equipo.

## Publicar cambios de código

Desde la carpeta del proyecto:

```powershell
.\desplegar.cmd
```

Esto es solo para cambios de código. Editar la carta o subir una foto no requiere
despliegue. No publicar ni aplicar migraciones remotas sin autorización del dueño.

## Si algo falla

Anotar la hora exacta, mesa, acción realizada y texto del error; tomar una foto si es
posible. Si se cae internet durante el servicio, continuar con las comanderas de papel.
