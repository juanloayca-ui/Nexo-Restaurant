# Estado actual — Sabores Andinos

**Corte de verificación: 7 de agosto de 2026.**

## Resumen ejecutivo

El sistema compila limpio y está publicado en Cloudflare. Las ocho migraciones existentes
están aplicadas en la D1 remota. Las pantallas del salón, cocina, carta, ventas y egresos
responden en producción.

La construcción técnica principal está completa. El siguiente riesgo ya no es una
funcionalidad faltante, sino la validación operativa con la smart TV y los celulares
reales, la revisión de datos de prueba y la ausencia de autenticación.

## Producción comprobada

- URL principal: `https://tu-proyecto.pages.dev`.
- Último despliegue observado: `(identificador omitido)`.
- D1: migraciones `0001` a `0008`, sin migraciones pendientes.
- R2: bucket `nexo-restaurant-photos` existente.
- Base remota al momento del corte:
  - 49 productos de carta;
  - 3 categorías: Platos, Bebidas y Porciones;
  - 10 productos con marca de foto;
  - 8 sesiones de mesa, de las cuales 1 estaba cerrada;
  - 0 gastos.

Esos registros no se clasificaron como reales o de prueba. No deben borrarse sin que el
dueño confirme su origen. En particular, hay sesiones abiertas que deben revisarse antes
de iniciar una jornada real.

## Funcionalidades vigentes

| Área | Estado |
| --- | --- |
| Salón de 11 mesas | Publicado |
| Pedidos, cantidades, notas y varios envíos por mesa | Publicado |
| Cocina en TV, tiempos y colores | Publicado |
| Cocina textual sin fotografías, con densidad según cantidad de platos | Publicado |
| Tablero de cocina completo, sin paginación ni rotación automática | Publicado |
| Anulados ocultos por completo en mesa y cocina, conservados en historial | Publicado |
| “Salió de cocina” y deshacer breve | Publicado |
| Entrega, anulación, cancelación, cobro y liberación | Publicado |
| Carta editable desde celular | Publicado |
| Fotos de platos desde celular y almacenamiento R2 | Publicado |
| Dashboard de ventas y Excel | Publicado |
| Egresos, gastos fijos/variables y Excel | Publicado |
| Agotado temporal durante tres horas | Publicado |
| Agotar o restaurar con pulsación larga desde la mesa | Publicado |
| Categorías configurables y Porciones | Publicado |

## Comportamientos clave implementados

- **No disponible** es indefinido y oculta el producto hasta reactivarlo.
- **Se acabó** conserva el producto visible, bloqueado y tachado; vence a las tres horas o
  se revierte antes con **Ya llegó**.
- Agotar un producto afecta únicamente pedidos nuevos.
- Cada ítem conserva sus datos históricos aunque el producto o la categoría cambien.
- Un ítem anulado permanece en la base con su marca y hora, pero no ocupa una fila en
  `/mesa/N` ni `/cocina`; la regla es igual para todas las categorías.
- Una categoría decide si los pedidos nuevos van a cocina; los pedidos ya creados no se
  mueven retroactivamente.
- Las fotos se ofrecen solo para `PLATO`; bebidas y porciones no muestran ese control.
- Las fotos siguen almacenadas y administrables, pero `/cocina` dejó de mostrarlas por
  decisión operativa tomada después de pruebas reales de densidad en la TV.
- Cocina muestra simultáneamente hasta 10 comandas en un grid adaptable; no pagina ni rota
  comandas o productos. Los casos superiores usan desborde manual anunciado.
- Ventas y gastos se calculan en céntimos enteros y se exportan a Excel.

## Validación técnica realizada en este corte

- `npm run revisar`: 0 errores y 0 advertencias.
- `npm run build`: correcto.
- El tablero sin carrusel se probó en navegador local a 1280×720 con 1, 2, 3, 4, 6,
  8, 9 y 10 comandas, y a 1920×1080 con 10. Todas las tarjetas, platos, notas y botones
  quedaron dentro del tablero; no aparecieron indicadores de página ni hubo cambios de
  posición durante 15 segundos de sondeos. Con 11 comandas apareció el aviso de desborde
  y las flechas llevaron la tercera fila completa al área visible. También se verificó que
  **Salió de cocina** retira solo su tarjeta y que una nueva comanda entra por sondeo.
- La cocina local se probó con 9 comandas y 36 renglones, incluidos casos de 1, 3, 5 y
  8 platos, nombres largos, notas y `(editado)`; el HTML no contiene imágenes
  ni solicitudes a `/api/fotos/` y conserva los 9 botones **Salió de cocina**.
- El flujo local aislado completó agregar, enviar, editar, anular, marcar salida, deshacer,
  entregar y cobrar; la mesa terminó `LIBRE`.
- La anulación se verificó además en una D1 local aislada con dos platos y una bebida: cada
  item desapareció de `/mesa/N`, los platos desaparecieron de `/cocina`, la última
  anulación quitó ambas tarjetas vacías y los tres registros siguieron en `items` con
  `anulado = 1` y `anulado_en` no nulo.
- Todas las rutas públicas principales: HTTP 200.
- `/api/categorias`: devuelve las tres categorías remotas.
- `/api/carta`: refleja categorías dinámicas y estado de agotado.
- Cloudflare D1: ninguna migración pendiente.
- Cloudflare R2: bucket remoto existente.

## Límites y riesgos vigentes

- No existe autenticación: quien tenga el enlace puede acceder a carta, ventas y gastos.
- No se ha certificado un turno completo en la smart TV real.
- Flechas y botón OK deben probarse con el control real de la TV.
- La cocina textual y el tablero completo pasaron la prueba visual local a 1280×720 y
  1920×1080; todavía falta certificar el resultado en el panel y control remoto reales.
- No se ha validado el flujo completo en los celulares reales de todos los meseros.
- El sistema depende de internet; el respaldo operativo sigue siendo papel.
- Hay datos remotos sin clasificar y sesiones abiertas.
- Solo 10 productos tienen marca de foto. Se conservan para uso futuro; completar el resto
  ya no es un requisito operativo de la pantalla de cocina actual.

El trabajo abierto y su orden está en `PENDIENTES.md`.
