> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — Dashboard de contabilidad

**Antes de empezar lee `docs/BRIEFING-PARA-OTRO-AGENTE.md` y `docs/CONTRATO.md`.**
Este documento asume que ya los leíste y conoces las convenciones del proyecto.

---

## 1. La buena noticia: los datos YA existen

**No hay que crear ningún registro nuevo ni tocar el flujo del mesero.**

Desde el primer día, cada vez que el mesero toca "Cobrar y cerrar mesa" se archiva la
venta completa. Este módulo es **solo de lectura** sobre datos que ya están guardados.

No construyas formularios de registro manual. No agregues escrituras. No modifiques
`cobrar`, `enviar`, ni nada del ciclo del mesero.

### Lo que hay disponible ahora mismo

**Tabla `sesiones_mesa`** — una fila por venta cerrada:

| Columna | Contenido |
|---|---|
| `id` | Número de la venta. **Este es el "ID del pedido"** del diseño |
| `mesa_numero` | 1 a 11 |
| `abierta_en`, `cerrada_en` | epoch ms UTC. Una venta está cerrada si `cerrada_en IS NOT NULL` |
| `primera_comanda_en` | Cuándo entró el primer pedido a cocina |
| `por_cobrar_en` | Cuándo pidieron la cuenta |
| `fecha_local` | `YYYY-MM-DD`, calendario de Lima al cobrar |
| `hora_local` | `HH:MM` de Lima al cobrar |
| `jornada_local` | **Día de SERVICIO** (corte a las 06:00). Usa ESTE para agrupar por día |
| `rotacion_ms` | Cuánto duró ocupada la mesa |
| `comensales` | Cuántos comieron (puede ser NULL) |
| `total_centavos` | Total cobrado |

**Tabla `items`** — el detalle de cada venta:

| Columna | Contenido |
|---|---|
| `sesion_id` | A qué venta pertenece |
| `tipo` | `PLATO` o `BEBIDA` ← **esta es la "categoría"** |
| `carta_id` | `TARDE`, `NOCHE` o `DOMINGOS` ← **este es el "turno"** |
| `codigo`, `nombre` | Identificador estable y nombre mostrado |
| `precio_centavos` | Precio **congelado al momento de pedirse**. No se mueve si después cambia la carta |
| `cantidad` | Unidades |
| `estado` | `BORRADOR` / `PEDIDO` / `ENTREGADO` |
| `anulado` | 1 = se anuló, **NO se le cobró al cliente** |
| `enviado_en`, `entregado_en` | Para el tiempo de cocina |

**Todo el dinero está en centavos, en enteros.** Nunca uses flotantes para plata.

---

## 2. Decisiones ya tomadas — respétalas

### Turno de una venta = `items.carta_id`

No lo deduzcas de la hora. Cada item ya sabe a qué carta pertenece. Los buckets son
**tres**, no dos: `TARDE`, `NOCHE` y `DOMINGOS`. El domingo no es un turno de otro día,
es un día completo con su propia carta.

### El día es `jornada_local`, no `fecha_local`

Existen las dos columnas. `jornada_local` es el día de servicio (lo cobrado antes de las
06:00 cuenta para el día anterior). **Agrupa siempre por `jornada_local`.** Deja
`fecha_local` y `hora_local` para mostrar el detalle de cada venta.

### Los anulados NO aparecen en ninguna parte

`anulado = 1` significa que el plato no se le cobró al cliente.

**Decisión explícita del cliente: los platos anulados no se muestran.** El dashboard
refleja únicamente lo que la gente pagó de verdad. Si el mesero anuló un plato, para
la contabilidad ese plato nunca existió.

- Exclúyelos de los totales, los promedios, el ranking, las estadísticas y la
  exportación.
- **No agregues ningún contador de anulados, ni ninguna sección de desperdicio.**
  Se le propuso al cliente y lo rechazó.

Solo entran al dashboard las sesiones con `cerrada_en IS NOT NULL` — es decir, mesas
que efectivamente pagaron.

### Ventas de S/ 0.00

Existe un caso legítimo: una mesa cuyo único plato se anuló y se soltó con "Liberar
mesa" se archiva con `total_centavos = 0`. **No las cuentes como pedidos** en el conteo
ni las metas en el ticket promedio (te lo hundirían). Se distinguen porque el total es 0
y todos sus items están anulados.

### Estado de la venta

El diseño pide guardar un "Estado". Como todas las filas con `cerrada_en` ya están
cobradas, deriva dos valores para mostrar:
- **Cobrada** — `total_centavos > 0`
- **Liberada sin consumo** — `total_centavos = 0`

No agregues una columna nueva a la base para esto.

---

## 3. Qué construir

### Ruta: `/ventas`

Una pantalla nueva. **Sin contraseña** — decisión explícita del cliente, ya advertido
del riesgo. No agregues login.

Se ve principalmente en computadora o tablet, pero **debe funcionar en celular**: el
dueño la va a abrir desde el suyo.

### Panel superior

- Fecha de hoy y **hora en tiempo real**
- Turno activo (reutiliza `src/lib/turno.ts`, no reimplementes la lógica)
- Total vendido
- Cantidad de pedidos

> **La hora la manda el servidor, no el navegador.** Ya existe ese patrón en
> `/cocina` (`ahora_ms` en la respuesta). Cópialo; el reloj del celular del dueño
> puede estar mal.

### Registro de ventas

Lista cronológica, **la más reciente arriba**:

`# de venta · Mesa · Hora · Productos · Total`

Al tocar una venta se despliega su detalle: cada producto con cantidad, precio unitario
y subtotal.

### Estadísticas

- Ventas del día
- Ventas por turno (los tres buckets)
- Ticket promedio *(excluyendo las ventas en cero)*
- Cantidad de pedidos
- Platos vendidos / bebidas vendidas
- **Ventas por hora** — usa `hora_local` del cobro
- Ventas por categoría (`PLATO` vs `BEBIDA`)

### Tiempos de operación (pedido explícitamente por el cliente)

Estos dos datos ya se están midiendo desde el primer día y **casi ningún restaurante los
tiene**. Dales su propia sección, bien visible:

**Tiempo de cocina por plato**
`items.entregado_en − items.enviado_en`, solo de items **no anulados** y con las dos
marcas presentes. Muestra el promedio **por plato**, en una tabla ordenada de más lento
a más rápido: `Plato · Veces vendido · Tiempo promedio`.

Es lo que le permite al dueño saber que el arroz con pato tarda 22 minutos y el caldo 6,
y ordenar la carta y la cocina con datos.

> Ojo: un plato que se cobró sin marcarse entregado tiene `entregado_en` en NULL.
> **Sáltalo, no lo cuentes como cero** — hundiría el promedio y sería mentira.

**Rotación de mesa**
`sesiones_mesa.rotacion_ms`, ya calculado y congelado al cerrar. Muestra el promedio
general y el promedio por mesa. Sirve para saber cuántas veces giró cada mesa y cuáles
se quedan ocupadas de más.

Ambos deben respetar los filtros de fecha y turno, y salir también en la exportación.

### Ranking

Productos más vendidos, de mayor a menor: `Producto · Cantidad · Total generado`.
Agrupa por `codigo`, no por `nombre` — un plato pudo haber sido renombrado y su código
es lo estable.

### Filtros

- Hoy
- Una fecha
- Rango de fechas
- Por turno: Tarde / Noche / Domingos / Todos

Los filtros deben aplicarse **en el servidor**, no trayendo todo y filtrando en el
navegador. La base va a crecer todos los días.

---

## 4. Exportación a Excel

Botón **"Exportar reporte"**, manual, con las mismas opciones de filtro.

Formato **`.xlsx` con varias hojas**: Resumen · Pedidos · Ranking · Totales ·
Estadísticas.

### Decisión técnica: genera el archivo EN EL NAVEGADOR

No lo generes en el servidor. Motivos:

1. Una librería de Excel pesa cientos de KB. Si entra al bundle del servidor, la carga
   **todo el mundo**, incluida la tele de cocina y los celulares de los meseros, que
   nunca van a exportar nada.
2. SvelteKit separa el código por ruta: si la librería solo se importa dentro de
   `/ventas`, únicamente la descarga quien abre esa página.

Usa import dinámico (`await import(...)`) dentro del manejador del botón, para que ni
siquiera se descargue hasta que el dueño toque "Exportar".

---

## 5. Actualización en tiempo real

**Polling, como todo el resto del sistema. No uses WebSockets.**

Cada **30 segundos** es más que suficiente: esto es análisis, no operación.
Reutiliza `src/lib/cliente/sondeo.ts`, que ya se auto-repara, pausa con la pestaña
oculta y limpia sus temporizadores.

**Cero `setInterval`.** Solo cadenas de `setTimeout`, como manda el contrato.

---

## 6. Gráficas

Hazlas con **SVG a mano**, sin librería de charts.

Son gráficas simples (barras por hora, barras por turno) y una librería agregaría peso
y una dependencia más para mantener. El proyecto no tiene ninguna hoy y conviene que
siga así. Usa las variables CSS de `src/lib/estilos/tokens.css`; no inventes colores.

Respeta `prefers-reduced-motion`.

---

## 7. Las trampas de esta tarea

**1. Rendimiento.** Estas consultas van a crecer todos los días. Agrega los índices que
hagan falta sobre `sesiones_mesa(jornada_local)` y `items(sesion_id)` — revisa cuáles ya
existen en `migrations/0001_esquema.sql` antes de crear duplicados. Corre
`EXPLAIN QUERY PLAN` sobre tus consultas nuevas y pégalo en tu reporte.

**2. No dupliques la lógica de turnos.** `src/lib/turno.ts` ya resuelve la zona horaria
de Lima y la selección de carta. Impórtala. **PROHIBIDO** `getDay()` / `getHours()`.

**3. El dinero es entero.** Todo en centavos. Divide entre 100 solo al mostrar, con el
formateador que ya existe en `src/lib/formato.ts`.

**4. La base está vacía.** Hoy no hay ninguna venta cerrada. Para desarrollar, siembra
datos de prueba llamando a la API real (abrir mesa → pedir → enviar → cobrar), varias
mesas en distintas horas y turnos. **Al terminar bórralos**: la base debe quedar con
11 mesas y cero ventas.

**5. No rompas nada.** Este módulo es de solo lectura. Si te ves modificando
`consultas.ts` en las funciones de escritura, o tocando `/cocina` o `/mesa/[numero]`,
te saliste del alcance.

---

## 8. Cómo verificar antes de dar esto por terminado

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
cd "C:\dev\nexo-restaurant"
npm run revisar     # 0 errores
npm run build       # exit 0
npm run dev
```

Abre `http://localhost:5173/ventas` (ojo: `localhost`, no `127.0.0.1` — Vite escucha
en IPv6) y comprueba **con datos sembrados por ti**:

1. Cierras una venta nueva y **aparece en la lista sin recargar** (dentro de 30 s)
2. Los totales cuadran: suma a mano el detalle de 2 o 3 ventas y compara
3. Un plato anulado **no aparece por ningún lado**: ni en el total, ni en el detalle de
   la venta, ni en el ranking, ni en el Excel
4. Una venta en S/ 0.00 no hunde el ticket promedio
5. Los tres turnos separan bien, incluido DOMINGOS
6. Los filtros por fecha y rango devuelven lo correcto
7. **Tiempo de cocina:** siembra dos platos, uno marcado entregado a los 2 minutos y
   otro a los 20, y comprueba que el promedio los refleja. Siembra un tercero cobrado
   **sin** marcar entregado y verifica que **no** entra al cálculo
8. **Rotación de mesa:** abre una mesa, ciérrala minutos después, y comprueba que el
   promedio cuadra con el tiempo real
9. El archivo `.xlsx` se descarga, **ábrelo** y verifica que las hojas tengan datos
   y que los totales coincidan con la pantalla
10. La vista del mesero y la de cocina siguen funcionando igual que antes

Al terminar: detén el servidor y **borra los datos de prueba**.

---

## 9. Lo que NO debes hacer

- **NO despliegues a producción.** El restaurante está usando el sistema en vivo.
  Deja los cambios probados en local; el dueño publica con `desplegar`.
- **NO agregues formularios de registro manual de ventas.**
- **NO toques el flujo del mesero ni la vista de cocina.**
- **NO agregues métodos de pago.**
- **NO agregues contraseñas.**
- **NO ejecutes comandos interactivos** (`wrangler login`, generadores sin flags):
  cuelgan. Para wrangler usa `$env:CI = "true"`.

---

## 10. Al terminar

Escribe `docs/estado/ESTADO-DASHBOARD.md` en español simple — **el dueño no programa** — con
qué quedó hecho, qué falta, cómo abrirlo y qué debe revisar él.

Sé honesto: si algo quedó a medias o no lo pudiste probar, dilo en vez de afirmar que
funciona.
