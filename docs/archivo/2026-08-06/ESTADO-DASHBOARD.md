# Estado del dashboard de ventas

## Qué quedó hecho

El dashboard de ventas quedó terminado, probado y **publicado en producción**
(verificado el 6 de agosto de 2026: `https://tu-proyecto.pages.dev/ventas` responde).

Se abre desde el botón **Ventas** del salón o escribiendo `/ventas` al final de la
dirección de la aplicación.

La pantalla muestra:

- la fecha y la hora del servidor;
- el turno activo;
- total vendido, cantidad de pedidos y ticket promedio;
- platos y bebidas vendidos;
- ventas por hora, turno y categoría;
- registro de ventas, con el detalle de cada pedido al tocarlo;
- productos más vendidos;
- tiempo promedio de cocina por plato;
- rotación promedio general y por mesa.

Los filtros permiten revisar hoy, una fecha o un rango y separar Turno Tarde, Turno
Noche, Domingos Criollos o todos. El servidor filtra antes de enviar los datos.

El botón **Exportar reporte** descarga un archivo Excel con cinco hojas: Resumen,
Pedidos, Ranking, Totales y Estadísticas. La librería de Excel se descarga únicamente
cuando se toca ese botón; no aumenta la carga normal del salón ni de cocina.

## Reglas contables respetadas

- El día se agrupa por jornada de servicio, con corte a las 06:00.
- Los turnos salen de la carta guardada en cada producto.
- Los productos anulados no aparecen en la pantalla ni en el Excel.
- Una venta de S/ 0.00 se muestra como **Liberada sin consumo**, pero no cuenta como
  pedido ni baja el ticket promedio.
- El dinero se calcula siempre en céntimos enteros.
- Un plato cobrado sin entrega marcada no entra al promedio de cocina.
- El módulo solo lee las ventas guardadas. No escribe ni cambia pedidos.

## Qué se probó

Se crearon ventas locales mediante el mismo flujo de la aplicación y se comprobaron
manualmente los resultados:

- seis ventas en los tres turnos y tres fechas;
- total S/ 120.00, cinco pedidos y ticket promedio S/ 24.00;
- una venta en cero sin afectar conteos ni promedios;
- un producto anulado ausente de pantalla, estadísticas y Excel;
- tiempos de cocina de 2, 8, 20 y 22 minutos;
- un plato sin entrega marcada, correctamente excluido del promedio;
- filtros de hoy, fecha, rango y los tres turnos;
- una venta nueva apareció sin recargar dentro del sondeo de 30 segundos;
- el Excel abrió correctamente, con cinco hojas, totales coincidentes y sin errores de
  fórmula;
- vista de celular a 390 × 844 sin desbordamiento y controles de 48 px o más;
- salón con 11 mesas y vista de cocina funcionando igual que antes.

La consulta usa los índices que ya existían; no se creó una migración duplicada.
`EXPLAIN QUERY PLAN` confirmó:

```text
SEARCH s USING INDEX ix_sesiones_jornada (jornada_local>? AND jornada_local<?)
SEARCH i USING INDEX ix_items_sesion (sesion_id=?) LEFT-JOIN
USE TEMP B-TREE FOR ORDER BY
```

Al terminar se borraron todas las ventas de prueba. La base local quedó con 11 mesas,
cero sesiones, cero comandas y cero items.

También pasaron:

- revisión de Svelte: 0 errores y 0 advertencias;
- compilación de producción: correcta.

## Qué falta

Falta que el administrador lo abra en su celular real y confirme que los números y el Excel le sirven
como los espera. El sistema todavía no lo usa ningún trabajador, así que aún no hay ventas
reales que mirar: hasta que el restaurante empiece a usarlo, el dashboard se verá en cero.
