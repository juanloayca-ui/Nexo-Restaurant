# Estado del módulo de egresos

## Qué quedó listo

El módulo de gastos quedó terminado dentro de la misma aplicación de Sabores Andinos.

- **Registrar gastos:** `/gastos`
- **Ver el panel:** `/gastos/panel`
- **Administrar productos:** `/gastos/productos`

El trabajador elige su nombre una sola vez en su celular, toca el producto, escribe la cantidad y el monto, y envía. Los botones son grandes y también existe la opción **Otros** para compras que todavía no están en la lista.

El dueño puede ver totales, promedios, gastos por categoría, trabajador y hora, evolución por días, ranking de productos y el detalle de cada compra. También puede filtrar por una fecha o por un rango y descargar un reporte Excel.

Desde **Administrar productos** se puede agregar, editar, ocultar o borrar un producto. Los gastos antiguos no cambian aunque después se renombre o borre el producto.

## Gastos fijos y variables

Cada producto puede marcarse como **Fijo** o **Variable**:

- **Fijo:** un gasto que se repite con cierta regularidad y que el negocio debe cubrir aunque las ventas cambien. El gas viene marcado así inicialmente.
- **Variable:** un gasto que normalmente cambia según lo que se compra o vende, como pollo, arroz o verduras.

Este desglose le ayuda al dueño a entender cuánto dinero necesita cubrir de manera regular y qué parte cambia con la operación. El panel muestra el total y el porcentaje de cada tipo.

Para reclasificar un producto, se abre `/gastos/productos`, se toca el producto, se cambia **Tipo de gasto** y se guardan los cambios. El cambio solo se usa en compras nuevas: los gastos anteriores conservan la clasificación que tenían cuando fueron registrados.

Los gastos existentes al aplicar esta mejora toman el tipo actual de su producto cuando todavía está disponible; los gastos libres de **Otros** o sin producto quedan como variables.

El ranking ahora se llama **En qué se va la plata** y se ordena por dinero invertido, de mayor a menor.

## Qué se comprobó

- Un gasto se registra en menos de 15 segundos.
- El celular recuerda al trabajador en la siguiente visita.
- Dos toques seguidos en enviar no crean dos gastos.
- El panel se actualiza solo cada 30 segundos.
- Los filtros y las sumas funcionan con varios días.
- El Excel se abrió y se revisaron sus cinco hojas: Resumen, Gastos, Ranking, Totales y Estadísticas.
- El Excel incluye el tipo en cada gasto y el total separado entre fijo y variable.
- Se comprobó que reclasificar Gas de fijo a variable no cambia ningún gasto de gas registrado anteriormente.
- El ranking se comprobó con cinco productos y quedó ordenado por dinero, no por cantidad.
- Se probó agregar, renombrar, ocultar y borrar un producto sin dañar gastos anteriores.
- Salón, cocina, carta y ventas siguen funcionando. También se hizo un pedido completo, se envió a cocina y se cobró.
- Todos los datos usados en las pruebas fueron borrados al terminar.

## Qué falta

No falta ninguna parte de esta tarea.

**Publicado el 6 de agosto de 2026.** Las migraciones `0004_egresos.sql` y
`0005_tipo_gasto.sql` están aplicadas en la D1 real (10 productos de gasto cargados, Gas
marcado como fijo) y las tres pantallas responden en producción. Se comprobó además que
las tablas de pedidos y de carta quedaron intactas: 11 mesas y 39 productos.

## Qué debe revisar el dueño

Antes de publicarlo, conviene que el dueño lo pruebe desde un celular real:

1. Abrir `/gastos` y registrar una compra normal.
2. Probar **Otros** con una compra que no esté en la lista.
3. Abrir `/gastos/panel` y revisar que los nombres y categorías sean los que usa el restaurante.
4. Entrar a `/gastos/productos` y ajustar la lista inicial si lo desea.
5. Descargar un Excel y confirmar que la presentación le resulte cómoda.
