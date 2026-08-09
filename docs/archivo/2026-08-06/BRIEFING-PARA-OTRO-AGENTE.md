# Briefing — Sistema de pedidos "Sabores Andinos"

Documento de traspaso para otro agente de programación. Escrito el 5 de agosto de 2026.
**Actualizado el 6 de agosto de 2026.**
Léelo entero antes de tocar código. La fuente de verdad técnica es `docs/CONTRATO.md`.

> **Antes de creerle a este documento, verifica contra el servidor.** La versión
> anterior afirmaba cosas que ya no eran ciertas y le hizo perder tiempo a un agente:
> daba por "no desplegado" lo que sí estaba publicado. Comprobar cuesta un minuto:
>
> ```
> npx.cmd wrangler d1 migrations list nexo_restaurant --remote
> npx.cmd wrangler pages deployment list --project-name nexo-restaurant
> ```
>
> Existe una copia gemela de este archivo en el Escritorio. Si editas una, copia la otra.

---

## 1. Qué es

Sistema web que reemplaza la comandera de papel entre el salón y la cocina de un
restaurante real en **Perú**. El mesero toma el pedido en su
celular; la cocina lo ve en una smart TV.

**No es** un sistema de caja ni de facturación. Es un canal de comunicación
salón–cocina; la cuenta de la mesa es un beneficio secundario.

**Está desplegado, pero TODAVÍA NO SE USA.** Al 6 de agosto de 2026 el dueño no se lo ha
pasado a ningún mesero ni a la cocina. Todo el movimiento que hubo en la base de
producción fue de pruebas. No hay ni una venta real guardada.

Eso cambia el nivel de riesgo: hoy se puede desplegar y probar en producción con
libertad. **El día que se lo entregue al equipo, esto deja de ser cierto** — vuelve a
preguntar antes de asumirlo.

### Restricciones de hardware (mandan sobre todo lo demás)

- **No hay computadora en el local.** Todo se accede por URL.
- Los meseros usan **sus propios celulares Android de gama media**, por navegador.
- La cocina tiene una **smart TV con navegador**, sin teclado ni mouse.
- **No se instala nada en ningún dispositivo.**
- El navegador de smart TV suele ser un **Chromium viejo** → el build apunta a **ES2018**.
  Si el bundle usa sintaxis moderna, la tele muestra pantalla en blanco.

---

## 2. Dónde está todo

```
Proyecto:      C:\dev\nexo-restaurant
Especificación original del cliente:
               C:\dev\especificacion-pedidos-nexo-restaurant.md
Contrato técnico (fuente de verdad, 1610 líneas):
               docs/CONTRATO.md
Estado de entrega etapa 1:      docs/ESTADO-ETAPA-1.md
Guía de uso para el equipo:     docs/COMO-SE-USA.md
```

**En producción (todas verificadas el 6 de agosto de 2026, responden 200):**

```
https://tu-proyecto.pages.dev                    → vista del mesero
https://tu-proyecto.pages.dev/mesa/1 … /mesa/11  → una mesa
https://tu-proyecto.pages.dev/cocina             → vista de la tele
https://tu-proyecto.pages.dev/carta              → editar la carta
https://tu-proyecto.pages.dev/ventas             → dashboard de ventas
https://tu-proyecto.pages.dev/gastos             → registrar un gasto
https://tu-proyecto.pages.dev/gastos/panel       → panel de gastos
https://tu-proyecto.pages.dev/gastos/productos   → productos de gasto
```

En local es lo mismo sobre `http://localhost:5173` (nunca `127.0.0.1`).

---

## 3. Stack y por qué

| Pieza | Elección | Motivo |
|---|---|---|
| Framework | **SvelteKit + TypeScript** | Bundle mínimo; importa en Android de gama media y en TV vieja |
| Hosting | **Cloudflare Pages** | El plan gratuito de Vercel **prohíbe uso comercial** en sus términos; el de Cloudflare no. Y Cloudflare no tiene arranque en frío (Render tarda ~50 s en despertar: inaceptable en servicio) |
| Base de datos | **Cloudflare D1** (SQLite) | Gratis, sin servidor, suficiente para 11 mesas |
| Sincronización | **Polling con `fetch`** | Deliberado, NO WebSockets. Una tele que se duerme o pierde wifi rompe un socket; un `fetch` cada 3 s se auto-repara |
| Build target | **ES2018** | Navegador de smart TV |

**Datos del despliegue:**

```
Proyecto Pages:   nexo-restaurant
Base D1:          nexo_restaurant
database_id:      REPLACE_WITH_YOUR_D1_DATABASE_ID
compatibility_flags = ["nodejs_compat"]    ← OBLIGATORIO
```

Sin `nodejs_compat` el Worker revienta al arrancar y **todo responde HTTP 522**. Ya pasó.

---

## 4. Modelo de datos

Timestamps en **epoch milisegundos UTC**. Migraciones en `migrations/`.

| Tabla | Qué representa |
|---|---|
| `mesas` | 11 fijas. Sillas: mesas 1–9 → 4, mesa 10 → 6, mesa 11 → 2 |
| `sesiones_mesa` | Una ocupación completa, de LIBRE a LIBRE. Campos clave: `abierta_en`, `cerrada_en`, `fecha_local`, `hora_local`, `jornada_local`, `rotacion_ms`, `comensales`, `por_cobrar_en` |
| `comandas` | **Un envío a cocina.** Una tarjeta de la tele = una comanda. Campos: `enviada_en`, `completada_en` (caché derivada), `salida_en` |
| `items` | Renglones de cualquier categoría. Congelan `nombre`, `tipo`, `va_a_cocina`, `precio_centavos`; además `sesion_id`, `comanda_id`, `carta_id`, `cantidad`, `nota`, `estado`, `anulado`, `entregado_en` |
| `categorias_producto` | Categorías dinámicas, su orden y si los pedidos nuevos van a cocina. Iniciales: PLATO, BEBIDA y PORCION |
| `productos_carta` | Catálogo editable. `activo` es indefinido; `agotado_desde` y `agotado_hasta` son el apagado temporal |
| `historial_disponibilidad` | Hechos “Se acabó” y restauraciones manuales, con nombre congelado y hora de regreso programada |

### Los tres timestamps que NO hay que confundir

```
items.entregado_en     → el MESERO dejó el plato en la mesa.
                         Cierra el plato, cuenta para el tiempo de cocina
                         y apaga el parpadeo de olvido en el celular.

comandas.completada_en → caché derivada: ya no quedan platos vivos.

comandas.salida_en     → el COCINERO dice, desde la tele, que la comanda
                         salió de su cocina. Apaga la tarjeta y NADA MÁS.
```

Un plato puede haber salido de la cocina y seguir sin llegar a la mesa. **Ese es justo
el caso que el aviso de olvido tiene que seguir cazando.** Si unificas estas marcas,
rompes la función más importante para el cliente.

---

## 5. Reglas de negocio que NO se negocian

- **Zona horaria `America/Lima`** vía `Intl.DateTimeFormat`. **PROHIBIDO** `getDay()` /
  `getHours()` del reloj del servidor: el servidor corre en UTC y eso abre la carta
  equivocada. Hay un test de bordes: 11:29, 11:30, 18:59, 19:00, 23:59, 00:00, sábado,
  domingo 21:00.

- **Selección de carta:**
  ```
  Domingo, cualquier hora   → DOMINGOS  (el día manda sobre la hora)
  Sábado, cualquier hora    → sin servicio + elección manual
  Lun–Vie 11:30 a 18:59     → TARDE
  Lun–Vie 19:00 a 11:29     → NOCHE  (cruza medianoche)
  ```
  Hay un botón discreto para cambiar de carta a mano (excepciones y eventos).

- **Jornada de servicio:** corte a las **06:00**. Lo cobrado entre medianoche y las 5:59
  se archiva como venta del día anterior. Se usa para **archivar ventas** y para la
  vigencia del cambio manual de carta. **NUNCA para elegir la carta.**

- **Las bebidas suman a la cuenta pero JAMÁS aparecen en la tele de cocina.**

- **La vista de cocina NUNCA expone precios ni totales**, ni siquiera como campo oculto
  del JSON. Hay una lista blanca en el endpoint.

- **Editar un plato NO reinicia el contador de su comanda ni la reordena.** Solo marca
  ese renglón como `(editado)` en rojo.

- **Estados de mesa:** `EN_COCINA` y `COMIENDO` se **deducen** de los platos, no son
  campos mutables que puedan desincronizarse. Solo `POR_COBRAR` y `LIBRE` son manuales.

- **Un pedido tardío devuelve la mesa a `EN_COCINA`** y reabre tarjeta en la tele,
  incluso si ya estaba en `POR_COBRAR`.

- **Antigüedad de comanda:** verde 0–9 min, ámbar 10–19, rojo 20+.

- **Aviso de olvido:** un plato con más de 15 minutos sin marcarse entregado parpadea
  en el celular del mesero.

- **Regla de usabilidad:** tres toques para el flujo principal — mesa → plato → enviar.

- **La tele:** refresca cada 3 s, pagina de a 9 tarjetas rotando cada 12 s, y muestra el
  reloj del servidor en la cabecera (si se congela, el cocinero lo nota).

- Respetar `prefers-reduced-motion`. **Cero `setInterval`** (solo cadenas de
  `setTimeout`, porque la tele queda abierta 8 horas). **Cero audio** en todo el repo.

- **Todo el texto visible en español peruano conversacional. Cero inglés.**

- **“Se acabó” se restaura por cálculo, no por ejecución:** un producto se puede pedir
  cuando `activo = 1` y `agotado_hasta` es NULL o ya venció. No hay cron, temporizador,
  barrido ni UPDATE automático. Los pedidos creados antes de agotarlo no se tocan.

---

## 6. Convenciones de código

- **Datos en `snake_case`.**
- **Sobre de respuesta:**
  ```json
  { "ok": true,  "ahora_ms": 123, "datos": { ... } }
  { "ok": false, "ahora_ms": 123, "error": { "codigo": "...", "mensaje": "..." } }
  ```
- **Un solo `ahora` por petición, pasado explícitamente.** NUNCA un reloj en variable de
  módulo: en Cloudflare conviven varias peticiones en el mismo isolate y se pisan entre
  sí en cada `await`.
- **Todo el SQL vive en `src/lib/servidor/consultas.ts`**, nunca en los endpoints (§6 del
  contrato). Los endpoints solo validan y llaman.
- SQL siempre parametrizado.
- Etiquetas de interfaz en `src/lib/formato.ts` como constantes `ETIQUETA_*`.

---

## 7. Qué está hecho

### Etapa 1 — terminada, verificada y DESPLEGADA

Vista mesero: salón de 11 mesas, carta automática por turno, agregar platos con cantidad
y notas frecuentes (`sin ají`, `ají aparte`, `sin cebolla`, `para llevar`,
`término medio`), enviar a cocina, marcar entregado, editar con marca visible, anular
plato ("se acabó el cuy"), bebidas, cobrar y cerrar, parpadeo a los 15 minutos.

Vista cocina: solo lectura, letra grande, fondo oscuro, cuadrícula de 3 columnas,
minutos transcurridos, bordes por antigüedad, `(editado)` en rojo, sin precios, sin
bebidas, refresco de 3 s, paginación automática.

### "Salió de cocina" — terminada, verificada, DESPLEGADA

Botón por comanda en la tele, operable con el control del televisor:
- Flechas mueven el foco entre tarjetas (navegación espacial por posición real)
- Enter/OK activa; también funciona con clic (Magic Remote de LG usa puntero)
- Contorno de foco cian, distinto del borde de antigüedad
- La rotación automática se pausa ~20 s mientras se navega
- **Ventana de deshacer de ~6 s**: la tarjeta queda gris con "Salió ✓ · OK para deshacer"
- La marca se manda al servidor **de inmediato**, no al final de la ventana
- El foco nunca queda perdido (hay reparación automática; si el foco se salió del
  tablero, el primer OK solo lo devuelve sin marcar nada — deliberado)

### Etapa 2, pedazo 1 — "Cancelar el pedido": terminado, verificado, DESPLEGADO

`POST /api/mesa/[numero]/cancelar` + botón con confirmación de un toque.
Borra items → comandas → sesión (ese orden, por las claves foráneas) y suelta la mesa.
Idempotente.

Verificado de punta a punta:
```
ANTES     mesa 4: EN_COCINA · S/49 · 1 comanda en la tele
CANCELAR  ok · LIBRE
DESPUÉS   mesa 4: LIBRE · S/0 · 0 comandas
rastro:   sesiones 0 · comandas 0 · items 0
```

---

## 8. Etapa 2 — terminada y DESPLEGADA

### Pedazo 2 — Editar la carta desde la app del mesero: terminado y verificado

La migración `0003_carta_en_base.sql` crea `productos_carta` y carga los 39 productos
que antes vivían en `src/lib/carta.ts`. La ruta `/carta`, accesible desde el salón, permite
crear y editar nombre, precio, carta, tipo y activo/inactivo. No tiene contraseña, por
decisión del cliente.

El código del producto queda estable aunque cambie el nombre. Los items siguen congelando
su propio nombre y precio. Se verificó localmente: un borrador creado a S/22 mantuvo 2200
céntimos después de subir la carta a S/23, y un borrador posterior tomó 2300. La carta se
restauró a S/22 al terminar la prueba.

También se verificaron crear producto, desactivar/reactivar y la exclusión inmediata del
producto inactivo en `GET /api/carta`. El producto temporal de prueba fue eliminado.

### Pedazo 3 — Fotos de los platos, solo en la TELE: terminado y verificado

**Motivo real: una de el personal de cocina NO SABE LEER.** La pantalla de texto no le sirve.
La tarjeta se rediseñó alrededor de la imagen, manteniendo la cantidad grande. Ahora busca
cada foto en `/api/fotos/<codigo>`, desde el almacén R2 de Cloudflare.

- Las fotos se ven **SOLO en la tele**. NO en el celular del mesero.
- El dueño las toma o elige desde el control de foto de `/carta`; no copia archivos.
- Un plato sin foto elimina el marco automáticamente y cae al texto actual.
- Cambiar o borrar una foto modifica su URL versionada; la cocina la actualiza sola sin
  remontar ni mover las demás tarjetas.
- **Ya no se cargan fotos dentro de `static/fotos-platos/`.** Su instructivo explica el
  método nuevo desde el celular.

Las notas ahora llevan un bloque ámbar con un signo `!` grande que significa “este plato
lleva indicación, pregunta”; el texto original sigue al lado. Se verificó a 1280×720 con
foto presente y ausente: la tarjeta quedó dentro de pantalla en ambos casos.

**Cambio construido localmente, todavía NO DESPLEGADO.** El bucket remoto tampoco se creó:
eso se hará solo cuando el dueño autorice publicar. Mientras no se carguen las 24 fotos de
platos (las 15 bebidas no llevan), la tele funciona en modo texto.

### Pedazo 4 — Dashboard de ventas (`/ventas`): terminado, verificado, DESPLEGADO

Ver `docs/ESTADO-DASHBOARD.md`. Totales, ticket promedio, ventas por hora/turno/categoría,
ranking, tiempos de cocina, rotación de mesas y exportación a Excel. Solo lee; no escribe.

### Pedazo 5 — Egresos (`/gastos`): terminado, verificado, DESPLEGADO

Ver `docs/ESTADO-EGRESOS.md`. Migraciones `0004_egresos.sql` y `0005_tipo_gasto.sql`,
aplicadas a la D1 real el 6 de agosto de 2026. Tres pantallas: registrar, panel y
administrar productos. Clasificación Fijo/Variable congelada en cada gasto.

### Pedazo 6 — “Se acabó” temporal: terminado y verificado por API local, NO DESPLEGADO

La migración `0007_agotado_temporal.sql` agrega `agotado_desde`, `agotado_hasta` y el
historial de disponibilidad. `/carta` y una pulsación larga en `/mesa/N` permiten marcar
**Se acabó** por 3 horas o devolver el producto antes con **Ya llegó**. El producto queda
visible, tachado y bloqueado; el endpoint para agregar ítems sigue rechazándolo.

La restauración se **calcula** al leer: no hay proceso programado. Repetir “Se acabó”
reinicia el plazo y guarda otro hecho. Un item enviado antes de agotar su producto sigue
en cocina y conserva normales la edición, anulación, entrega y cobranza.

Ver `docs/ESTADO-AGOTADO.md`.

### Pedazo 7 — Categorías configurables: terminado y verificado por API local, NO DESPLEGADO

La migración `0008_categorias.sql` agrega `categorias_producto`, quita los CHECK fijos de
PLATO/BEBIDA y congela `items.va_a_cocina`. `/carta`, `/mesa/N`, cocina, ventas y Excel
usan categorías dinámicas. Las fotos siguen limitadas a PLATO.

La migración conservó todos los conteos y pasó `foreign_key_check`; Porciones y la
congelación de categorías se probaron de extremo a extremo por API. La inspección visual
a 390×844 y dos pestañas sigue pendiente porque el navegador integrado bloqueó localhost.
Ver `docs/ESTADO-CATEGORIAS.md`.

### Estado de las migraciones

Producción conserva las migraciones autorizadas hasta `0007`. `0008_categorias.sql`
existe y fue verificada sobre una copia local, pero la base de trabajo se restauró al
estado previo y **no se aplicó en remoto**. Requiere autorización del dueño.

---

## 9. Decisiones del cliente que ANULAN la especificación original

Están por encima del documento de spec. No las revivas:

| Tema | Decisión |
|---|---|
| **Sonido** | **ELIMINADO.** La spec pedía una campana al entrar un pedido. El cliente lo descartó. No hay `Audio()` en el repo |
| **Cancelaciones** | Se **borran sin dejar rastro**, no se archivan como pérdida. Se le advirtió que así no puede medir cuánto le cancelan al mes y lo eligió igual |
| **Contraseñas** | **Ninguna por ahora**, ni para editar la carta ni para nada. Las pondrá más adelante |
| **Fotos** | Solo en la tele. Las toma o elige desde `/carta`; se guardan en R2 |
| **Horario** | Cierran 11:30 pm y nunca cobran pasada medianoche |
| **Dominio propio** | No compró. La tele entra por URL guardada como marcador |

**Ya no está fuera de alcance:** el dashboard de ventas se construyó y se publicó
(`/ventas`), y además se agregó el módulo de egresos (`/gastos`). La exportación es a
**Excel**, no CSV, y la librería se descarga solo al tocar el botón, para no engordar la
carga del salón ni de la cocina.

---

## 10. Trampas del entorno (Windows) — esto te va a ahorrar horas

```powershell
# 1. Node es PORTÁTIL, no está en Program Files. Antes de cualquier npm/npx:
$env:Path = "C:\dev\node-portable;" + $env:Path
```

- **La política de ejecución de PowerShell es `Restricted`** en LocalMachine → los `.ps1`
  no corren. Usa **`npx.cmd`** en vez de `npx`, o
  `powershell -ExecutionPolicy Bypass -File ...`. Por eso existe `desplegar.cmd`, que
  envuelve a `desplegar.ps1`.

- **Rutas con corchetes** (`src/routes/mesa/[numero]/`) necesitan **`-LiteralPath`** en
  PowerShell; si no, `Test-Path` da falso negativo.

- **Wrangler pide confirmación** en varios comandos y cuelga el shell no interactivo.
  Solución: `$env:CI = "true"`.

- **Vite dev escucha en `localhost` (IPv6)**. `http://127.0.0.1:5173` **falla**.
  Usa `http://localhost:5173`.

- **Cambiar el `database_id` invalida la base D1 local** de miniflare: se queda sin
  tablas y todo responde 500. Solución: `npm run base:local`.

- **NUNCA ejecutes comandos interactivos** (`wrangler login`, generadores sin flags):
  cuelgan el proceso indefinidamente.

### Comandos del proyecto

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor local en `http://localhost:5173` |
| `npm run revisar` | `svelte-kit sync && svelte-check` |
| `npm run build` | Build de producción |
| `npm run base:local` | Aplica migraciones a la base D1 **local** |
| `npm run base:remota` | Aplica migraciones a la base D1 **de Cloudflare** |
| `desplegar` | Atajo `.cmd` que compila y publica a producción |

---

## 11. Pendientes conocidos y riesgos abiertos

- **NUNCA se ha probado en la smart TV real ni en un celular de mesero real.** Todo lo
  verificado fue en la computadora del dueño. Es el riesgo más alto del proyecto.

- **La tecla OK del control no se pudo verificar** desde el entorno de desarrollo: las
  teclas sintéticas no producen la activación nativa del botón (se comprobó con un botón
  de control en una página limpia: no recibió ni la tecla ni el clic). Las flechas sí
  llegan y mueven el foco, y el clic con puntero sí funciona. **Hay que probar el OK en
  la tele de verdad.**

- **Las 24 fotos de los platos siguen sin subirse.** Ver §8.

- El sistema **no tiene autenticación de ningún tipo**. Cualquiera con el enlace entra.
  Ahora pesa más que antes: con `/ventas` y `/gastos` publicados, el enlace expone las
  ventas y los gastos del negocio, no solo la carta.

- Existe un caso deliberado donde se archiva **una venta de S/ 0.00**: cuando el único
  item de la mesa se anuló y se usa "liberar". Es intencional y distinguible (total 0 y
  todos los items anulados).

### El "1 de 2" de la tele NO es un bug — no lo vuelvas a perseguir

La versión anterior de este documento decía que la tarjeta mostraba "1 de 2" aunque todos
los platos cupieran. **Se investigó a fondo el 6 de agosto de 2026 y no se pudo
reproducir.** Se midió sobre el DOM real en 1280×720 y 1920×1080, con tableros de 1 a 9
tarjetas, de 2 a 7 platos, con notas y sin notas. En todos los casos el indicador apareció
**solo** cuando el contenido de verdad no entraba en la ventana.

También se descartó la sospecha del redondeo: se corrió el mismo algoritmo con los enteros
de `offsetTop`/`offsetHeight` (los que usa el código) contra los valores exactos de
`getBoundingClientRect()`, y **el número de páginas coincidió siempre**. De hecho el
redondeo sesga hacia *menos* páginas, no más.

Lo que sí pasa, y es lo que seguramente originó el reporte: cuando una tarjeta se parte,
la página 1 puede quedar con **hueco visible en blanco** — por ejemplo dos platos ocupando
112 px en una ventana de 180 px. Se ve espacio vacío *y* dice "1 de 2", así que parece que
todo cabía. No es así: el siguiente plato lleva bloque de nota y mide 79 px, que no entran
en los 68 px que sobran. El corte es correcto y además es el óptimo.

**Conclusión: `TarjetaComanda.svelte` no necesita arreglo aquí.** Si algún día se quiere
tocar, que sea por estética del hueco, no por corrección.

---

## 12. Cómo trabajar en este proyecto

1. **Lee `docs/CONTRATO.md` antes de tocar nada.** Es la fuente de verdad de nombres de
   tabla, campos, formas de JSON y tokens de diseño.
2. Un pedazo por vez, completo, antes de pasar al siguiente.
3. **No basta con que compile.** Levanta el servidor y prueba el flujo de verdad en el
   navegador. Varios bugs graves de este proyecto solo aparecieron al abrir la app —
   por ejemplo, la tele mostraba 1 plato de 4 a 1080p y 0 de 4 a 720p, con el código
   compilando perfecto y tres auditorías de código dándolo por bueno.
4. Al terminar: `npm run revisar` y `npm run build` tienen que pasar limpios, el servidor
   detenido y la base local limpia (11 mesas, sin sesiones ni comandas de prueba).
5. **El despliegue lo decide el dueño, siempre.** Hoy el sistema está publicado pero
   todavía no lo usa nadie (§1), así que publicar no interrumpe ningún servicio: pídeselo
   y hazlo. En cuanto se lo entregue al equipo esto cambia — vuelve a preguntar.
   Orden obligatorio: **primero `npm run base:remota`, después `desplegar`.** Al revés,
   el código nuevo busca tablas que no existen. Y date unos minutos: el dominio principal
   tarda en propagar y devuelve 404 un rato después de publicar.
6. Reporta con honestidad. Si algo quedó a medias o no lo pudiste probar, dilo
   explícitamente en vez de afirmar que funciona.
