# PROJECT HANDOFF — Sabores Andinos

> **Documento oficial de traspaso del proyecto.**
> Escrito el 6 de agosto de 2026. **Actualizado el 6 de agosto de 2026, por la tarde**,
> tras publicar tres módulos más.
> Dirigido a cualquier ingeniero o agente de IA que continúe el desarrollo sin haber
> participado en su construcción.

**Todo lo que dice este documento fue verificado contra el código y la base de datos
reales el día que se escribió**, no reconstruido de memoria. Los nombres de tabla,
columnas, rutas y endpoints salieron de consultar el sistema.

> ## ⚠️ Verifica antes de creerle a este documento
>
> La versión de la mañana daba por "no desplegado" lo que ya estaba publicado y le hizo
> perder tiempo a un agente. Comprobar el estado real cuesta un minuto:
>
> ```powershell
> $env:Path = "C:\dev\node-portable;" + $env:Path
> $env:CI = "true"
> npx.cmd wrangler d1 migrations list nexo_restaurant --remote
> npx.cmd wrangler pages deployment list --project-name nexo-restaurant
> ```
>
> Y prueba las URLs. Si este documento y el servidor no coinciden, **manda el servidor**.

---

## Índice

1. [Visión del producto](#1-visión-del-producto)
2. [Estado actual](#2-estado-actual)
3. [Arquitectura](#3-arquitectura)
4. [Tecnologías](#4-tecnologías)
5. [Base de datos](#5-base-de-datos)
6. [Flujo de la aplicación](#6-flujo-de-la-aplicación)
7. [Componentes](#7-componentes)
8. [APIs](#8-apis)
9. [Dashboard de ingresos](#9-dashboard-de-ingresos)
10. [Módulo de egresos](#10-módulo-de-egresos)
11. [Convenciones del proyecto](#11-convenciones-del-proyecto)
12. [Decisiones técnicas](#12-decisiones-técnicas)
13. [Problemas conocidos](#13-problemas-conocidos)
14. [Roadmap](#14-roadmap)
15. [Estado del código](#15-estado-del-código)
16. [Recomendaciones](#16-recomendaciones)

---

# 1. Visión del producto

## El problema

**Sabores Andinos** es un restaurante real en **Perú**.

Antes de este sistema, la comunicación entre el salón y la cocina era **papel**: el
mesero anotaba el pedido en una comandera, caminaba a la cocina y lo dejaba. Los
problemas de ese método:

- Papeles que se pierden o se traspapelan
- Letra ilegible
- La cocina no sabe cuánto lleva esperando cada pedido
- Nadie sabe cuánto tarda realmente cada plato
- Las ventas del día se suman a mano al cierre
- Los gastos diarios (aceite, gas, verduras) no quedan registrados en ninguna parte

## El objetivo

**No es un sistema de caja ni de facturación electrónica.** Es un canal de comunicación
salón–cocina; la cuenta de la mesa es un beneficio secundario que salió gratis del
diseño.

El objetivo primario, en orden:

1. Que el pedido llegue a la cocina sin papel y sin errores
2. Que la cocina vea cuánto lleva esperando cada comanda
3. Que la cuenta de la mesa se arme sola
4. Que quede registro de todo para poder analizarlo después

## La restricción que manda sobre todo el diseño

**No hay computadora en el restaurante.**

- Los meseros usan **sus propios celulares Android de gama media**, por navegador
- La cocina tiene una **smart TV con navegador**, sin teclado ni mouse
- **No se instala nada en ningún dispositivo** — todo se accede por URL
- El navegador de smart TV suele ser un **Chromium viejo**

Esta restricción explica prácticamente todas las decisiones técnicas del proyecto. Si
un cambio la ignora, el cambio está mal.

## Visión a largo plazo

El dueño ha expresado, en orden de interés:

1. **Dashboard ejecutivo** que compare ingresos contra egresos en una sola pantalla
2. **Inventario automático** con descuento de stock a partir de los gastos
3. **Control de proveedores** e historial de compras
4. **Alertas de gastos excesivos**
5. Manejo de varios locales

**Nada de eso está implementado ni debe implementarse todavía.** Pero la arquitectura
ya está preparada para el punto 1: ingresos y egresos comparten base de datos y ambos
agrupan por la misma "jornada de servicio", así que compararlos es una consulta, no una
migración.

---

# 2. Estado actual

## Resumen de una línea

**Todo está desplegado y verificado en producción. Nada está pendiente de publicar.**
Pero **el restaurante todavía no lo usa**: ver el aviso de abajo.

## ⚠️ EL SISTEMA ESTÁ PUBLICADO PERO NO EN USO

Al 6 de agosto de 2026, **el administrador no se lo ha pasado a ningún mesero ni a la cocina.** Todo
el movimiento que hubo en la base de producción fue de pruebas suyas o de agentes de IA.
**No hay ni una venta real guardada.**

Se comprobó con los contadores de `sqlite_sequence`: se crearon 10 sesiones, 9 comandas y
14 items en algún momento, y se borraron. Todo de prueba.

**Eso cambia el nivel de riesgo:** hoy se puede desplegar y probar en producción con
libertad, porque no hay servicio que interrumpir. **El día que se lo entregue al equipo,
esto deja de ser cierto** — vuelve a preguntárselo antes de asumirlo.

## En producción — todo verificado

| Módulo | Ruta | Estado |
|---|---|---|
| **Salón** | `/` | ✅ Desplegado y verificado |
| **Mesa / toma de pedido** | `/mesa/[numero]` | ✅ Desplegado y verificado |
| **Cocina (smart TV)** | `/cocina` | ✅ Desplegado y verificado |
| **Carta editable** | `/carta` | ✅ Desplegado y verificado |
| **Dashboard de ingresos** | `/ventas` | ✅ Desplegado y verificado |
| **Registro de gastos** | `/gastos` | ✅ Desplegado y verificado |
| **Panel de egresos** | `/gastos/panel` | ✅ Desplegado y verificado |
| **Productos de gasto** | `/gastos/productos` | ✅ Desplegado y verificado |

**URL de producción:** `https://tu-proyecto.pages.dev`

**Migraciones: `0001` a `0007` aplicadas en local Y en producción.** No queda ninguna
pendiente.

## Fotos de platos — ahora se suben desde el celular

**Cambió por completo respecto a la versión de la mañana.** Ya no son archivos estáticos
que obligan a republicar el sistema.

- Se guardan en **Cloudflare R2** (bucket `nexo-restaurant-fotos`), con el código del
  producto como clave y sin extensión
- El dueño las sube **desde su celular**, en `/carta` → tocar el plato → *Tomar o elegir foto*
- Se achican en el navegador antes de subir: 800 px de lado mayor, apuntando a menos de
  150 KB. Verificado: una foto real de 2 MB terminó en 86 KB y se distingue en la tele
- La tele las pide a `/api/fotos/{codigo}?v={foto_actualizada_en}` y se actualizan solas
  en segundos, **sin republicar y sin recargar la tele**
- Un plato sin foto elimina el marco y cae al diseño de texto, igual que antes

**Todavía no hay fotos cargadas.** El mecanismo está listo y probado contra producción;
falta que el dueño suba las de sus 24 platos.

Motivo del requisito: **parte del personal de cocina puede no leer con fluidez.** Cuando
ese es el caso, la foto no es un adorno: es la comanda. Es un requisito de accesibilidad,
no una mejora estética.

## "Se acabó" con restauración automática

Un producto se puede marcar como agotado y **vuelve solo a las 3 horas**, sin que nadie
haga nada.

- Se marca desde `/carta` o manteniendo presionado un producto en `/mesa/N`
- En el celular no desaparece: queda tachado y bloqueado; otro celular se actualiza con
  el mismo ciclo de sondeo de la mesa
- La duración vive en `HORAS_AGOTADO` en `src/lib/constantes.ts`
- **No hay proceso programado.** La restauración se **calcula** en cada consulta
  comparando `agotado_hasta` con el `ahora` de la petición. Ver sección 12
- Queda registro en `historial_disponibilidad`, con nombre congelado

## Lo que NO existe y no debe construirse sin pedirlo

- Autenticación de cualquier tipo (decisión explícita del dueño)
- Fotos de comprobantes de gasto (evaluado y descartado)
- Métodos de pago
- Boleta impresa
- División de cuenta entre comensales
- Identificación de qué mesero atendió cada mesa
- Inventario, proveedores, alertas
- Dashboard ejecutivo (ingresos vs egresos)
- Manejo de varios locales
- Modo sin conexión

---

# 3. Arquitectura

## Vista general

```
   CELULAR DEL MESERO            SMART TV DE COCINA        CELULAR DEL TRABAJADOR
   (Chrome Android)              (Chromium viejo)          (registro de gastos)
          │                             │                          │
          │  polling 5 s                │  polling 3 s             │
          └──────────────┬──────────────┴──────────────────────────┘
                         │  HTTPS
                         ▼
         ┌───────────────────────────────────────┐
         │      Cloudflare Pages + Workers       │
         │   SvelteKit (SSR + endpoints API)     │
         │   adapter-cloudflare                  │
         └───────────────────┬───────────────────┘
                             │  binding D1
                             ▼
                 ┌───────────────────────┐
                 │   Cloudflare D1        │
                 │   (SQLite serverless)  │
                 └───────────────────────┘
```

## Frontend

**SvelteKit con Svelte 5 (runas: `$state`, `$derived`, `$props`).**

- Cada pantalla es una ruta con su `+page.svelte` y, cuando necesita datos iniciales,
  su `+page.server.ts`
- **No hay estado global ni store compartido.** Cada página mantiene su propio estado y
  lo refresca con su propio sondeo. Es deliberado: simplifica el razonamiento y evita
  que un bug en una pantalla contamine otra.
- **Cero librerías de UI, cero librerías de gráficas.** Todo el CSS y todos los SVG
  están escritos a mano. La única dependencia de producción es `xlsx`, y se carga bajo
  demanda.

## Backend

**Endpoints de SvelteKit (`+server.ts`) corriendo en Cloudflare Workers.**

Patrón estricto en tres capas:

```
+server.ts          → valida la entrada, llama, envuelve la respuesta. SIN SQL.
consultas.ts        → todo el SQL del sistema principal
consultasEgresos.ts → todo el SQL del módulo de egresos (aislado a propósito)
```

**El SQL nunca vive en un endpoint.** Es regla del contrato (§6) y se cumple en todo el
código actual.

## Comunicación: polling, NO WebSockets

**Decisión deliberada y no negociable.** Todas las pantallas se sincronizan con `fetch`
periódico:

| Pantalla | Intervalo |
|---|---|
| Cocina | 3 segundos |
| Mesa | 5 segundos |
| Salón | 5 segundos |
| Dashboards | 30 segundos |

**Por qué no WebSockets:** la tele de la cocina se duerme, pierde wifi y suspende la
pestaña. Un socket se cae y hay que reconectar con lógica frágil que falla en silencio.
Un `fetch` cada 3 segundos se auto-repara solo: si uno falla, el siguiente funciona.

La utilidad de sondeo (`src/lib/cliente/sondeo.ts`) implementa:
- Cadenas de `setTimeout` encadenadas, **nunca `setInterval`** (setInterval acumula
  peticiones cuando la red se pone lenta y la tele lleva 8 horas abierta)
- Pausa automática cuando la pestaña está oculta
- Reintento con reconexión y limpieza de temporizadores al destruirse

## Eventos

**No hay sistema de eventos, colas ni pub/sub.** Todo el estado se deriva de la base de
datos en cada consulta. Esto es intencional: no hay nada que pueda quedar
desincronizado.

## Flujos principales

Ver la [sección 6](#6-flujo-de-la-aplicación) para el detalle paso a paso.

---

# 4. Tecnologías

## Stack

| Pieza | Elección | Por qué |
|---|---|---|
| **Framework** | SvelteKit + Svelte 5 | Bundle mínimo. Importa de verdad en un Android de gama media y en un Chromium viejo de smart TV. React habría pesado 3–5× más |
| **Lenguaje** | TypeScript | `svelte-check` con 0 errores es parte del criterio de aceptación de cada tarea |
| **Hosting** | Cloudflare Pages | Ver abajo |
| **Base de datos** | Cloudflare D1 (SQLite) | Gratis, sin servidor, más que suficiente para 11 mesas |
| **Sincronización** | Polling con `fetch` | Ver sección 3 |
| **Excel** | `xlsx` (SheetJS) 0.18.5 | Única dependencia de producción. Import dinámico |
| **Build target** | ES2018 | Navegador de smart TV |

## Por qué Cloudflare y no otro

Esta decisión se evaluó explícitamente y conviene no revertirla sin leer esto:

- **Vercel plan gratuito PROHÍBE el uso comercial** en sus términos. Es un restaurante
  que factura. Estaríamos fuera de términos, con riesgo de suspensión de cuenta. El
  plan Pro son $20/mes.
- **Render y Fly.io gratuitos apagan el servicio tras 15 minutos de inactividad** y
  tardan ~50 segundos en despertar. Traducción: el primer pedido del turno, el mesero
  mira una pantalla en blanco durante casi un minuto. Inaceptable en servicio.
- **Cloudflare permite uso comercial en su capa gratuita y no tiene arranque en frío.**

## Dependencias

```jsonc
// dependencies
"xlsx": "^0.18.5"          // SheetJS, SOLO para exportar. Import dinámico.

// devDependencies
"@cloudflare/workers-types"
"@sveltejs/adapter-cloudflare"
"@sveltejs/kit"
"@sveltejs/vite-plugin-svelte"
"svelte"
"svelte-check"
"typescript"
"vite"
"wrangler"
```

**No hay ninguna otra dependencia de producción, y eso es deliberado.** Antes de agregar
una, considerar si se puede escribir a mano en menos de 100 líneas. Precedente: los
polyfills ES5 para smart TV son 30 líneas escritas a mano en `src/app.html` en lugar de
`@vitejs/plugin-legacy` + `core-js`.

## Scripts de npm

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor local en `http://localhost:5173` |
| `npm run build` | Build de producción |
| `npm run preview` | Sirve el build |
| `npm run revisar` | `svelte-kit sync && svelte-check` — **debe dar 0 errores** |
| `npm run revisar:continuo` | Lo mismo en modo watch |
| `npm run base:crear` | `wrangler d1 create nexo_restaurant` |
| `npm run base:local` | Aplica migraciones a la base D1 **local** |
| `npm run base:remota` | Aplica migraciones a la base D1 **de producción** |
| `npm run desplegar` | Build + `wrangler pages deploy` |

Además, en la raíz: **`desplegar.cmd`** — atajo que envuelve `desplegar.ps1` sorteando
la política de ejecución de Windows (ver sección 13).

## Datos de infraestructura

```
Proyecto Cloudflare Pages:  nexo-restaurant
Base de datos D1:           nexo_restaurant
database_id:                REPLACE_WITH_YOUR_D1_DATABASE_ID
Bucket R2:                  nexo-restaurant-fotos      (binding FOTOS)
Región D1:                  ENAM
Cuenta:                     juanloayca@gmail.com
compatibility_date:         2025-01-01
compatibility_flags:        ["nodejs_compat"]   ← OBLIGATORIO
```

**R2 quedó habilitado el 6 de agosto de 2026.** Hubo que activarlo desde el panel de
Cloudflare —`wrangler` no puede— y la cuenta pidió tarjeta aunque las fotos entran de
sobra en la capa gratuita de 10 GB: 30 fotos de ~150 KB son menos de 5 MB.

**Los bindings de D1 y R2 van declarados DOS VECES en `wrangler.toml`:** producción y
`[env.preview]`. Si falta el de preview, los despliegues de vista previa arrancan sin
base ni bucket y revientan al primer uso.

> **Sin `nodejs_compat` el Worker revienta al arrancar y TODA la aplicación responde
> HTTP 522.** Ya ocurrió una vez en el primer despliegue. El aviso aparece durante el
> deploy como un WARNING fácil de ignorar; no lo ignores.

---

# 5. Base de datos

**Motor:** SQLite vía Cloudflare D1.
**Todos los timestamps son enteros: epoch milisegundos UTC.**
**Todo el dinero son enteros en centavos.** Nunca flotantes para plata.

## Tablas del sistema principal

### `mesas`
Las 11 mesas físicas. Datos fijos, sembrados en la migración 0001.

| Columna | Tipo | Notas |
|---|---|---|
| `numero` | INTEGER PK | 1 a 11 |
| `sillas` | INTEGER NOT NULL | Capacidad física. El repositorio siembra 11 mesas de 4 sillas; es configuración de cada local (Sabores Andinos usa 4 en las mesas 1–9, 6 en la 10 y 2 en la 11) |

### `sesiones_mesa`
**Una ocupación completa de una mesa, de LIBRE a LIBRE.** Es la unidad de "venta".

| Columna | Tipo | Notas |
|---|---|---|
| `id` | INTEGER PK | Es el "número de venta" |
| `mesa_numero` | INTEGER NOT NULL | FK a `mesas` |
| `abierta_en` | INTEGER NOT NULL | Cuándo se sentó el cliente |
| `primera_comanda_en` | INTEGER | Cuándo entró el primer pedido a cocina |
| `por_cobrar_en` | INTEGER | Cuándo pidieron la cuenta (marca manual) |
| `cerrada_en` | INTEGER | **NULL = sesión abierta.** No NULL = venta cerrada |
| `comensales` | INTEGER | Cuántos comieron. Puede ser NULL |
| `total_centavos` | INTEGER NOT NULL | Total cobrado, congelado al cerrar |
| `fecha_local` | TEXT | `YYYY-MM-DD` de Lima al cobrar |
| `hora_local` | TEXT | `HH:MM` de Lima al cobrar |
| `jornada_local` | TEXT | **Día de SERVICIO.** Ver sección 12 |
| `rotacion_ms` | INTEGER | `cerrada_en − abierta_en`, congelado al cerrar |
| `actualizado_en` | INTEGER NOT NULL | |

**Restricción importante:** hay un índice único parcial
`ux_sesiones_abierta_por_mesa` que garantiza **una sola sesión abierta por mesa**. Es la
protección de base de datos contra dos meseros abriendo la misma mesa a la vez.

### `comandas`
**Un envío a cocina.** Una tarjeta de la tele = una comanda.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | INTEGER PK | |
| `sesion_id` | INTEGER NOT NULL | FK a `sesiones_mesa` |
| `mesa_numero` | INTEGER NOT NULL | Desnormalizado para la consulta de cocina |
| `enviada_en` | INTEGER NOT NULL | **Nunca se actualiza.** Editar un plato no reinicia este contador |
| `completada_en` | INTEGER | Caché derivada: ya no quedan platos vivos |
| `salida_en` | INTEGER | **El cocinero marcó que salió de su cocina** |
| `actualizado_en` | INTEGER NOT NULL | |

### `items`
Renglones de cualquier categoría de una sesión.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | INTEGER PK | |
| `sesion_id` | INTEGER NOT NULL | FK a `sesiones_mesa` |
| `comanda_id` | INTEGER | **NULL mientras es borrador.** Se llena al enviar a cocina |
| `tipo` | TEXT NOT NULL | Código de `categorias_producto`: PLATO, BEBIDA, PORCION o uno nuevo |
| `va_a_cocina` | INTEGER NOT NULL | 0/1 **congelado al pedir**. La cocina no lo deduce con JOIN |
| `carta_id` | TEXT NOT NULL | `TARDE` / `NOCHE` / `DOMINGOS` |
| `codigo` | TEXT NOT NULL | Código del producto. **Clave estable** |
| `nombre` | TEXT NOT NULL | **Copiado al pedir.** No se reescribe si el producto se renombra |
| `precio_centavos` | INTEGER NOT NULL | **Congelado al pedir.** No se mueve si cambia la carta |
| `cantidad` | INTEGER NOT NULL | Máximo 99 |
| `nota` | TEXT NOT NULL | Indicación ("sin ají"). Cadena vacía si no hay |
| `estado` | TEXT NOT NULL | `BORRADOR` → `PEDIDO` → `ENTREGADO` |
| `editado` | INTEGER NOT NULL | 0/1. Marca `(editado)` en rojo en la tele |
| `anulado` | INTEGER NOT NULL | 0/1. **Anulado ≠ borrado**: sigue en el detalle pero no se cobra |
| `creado_en` | INTEGER NOT NULL | |
| `enviado_en` | INTEGER | Cuándo pasó a PEDIDO |
| `entregado_en` | INTEGER | **El MESERO lo dejó en la mesa** |
| `editado_en`, `anulado_en` | INTEGER | |
| `actualizado_en` | INTEGER NOT NULL | |

### `productos_carta`
La carta, editable desde `/carta`. Migró desde `src/lib/carta.ts` en la migración 0003.

| Columna | Tipo | Notas |
|---|---|---|
| `codigo` | TEXT PK | Generado por el servidor desde carta + nombre. **No cambia al renombrar** |
| `carta_id` | TEXT NOT NULL | `TARDE` / `NOCHE` / `DOMINGOS` |
| `tipo` | TEXT NOT NULL | Código de categoría, sin CHECK fijo |
| `nombre` | TEXT NOT NULL | |
| `precio_centavos` | INTEGER NOT NULL | |
| `activo` | INTEGER NOT NULL | **Apagado INDEFINIDO**, manual. 0 = no aparece y rechaza el pedido forzado |
| `foto_actualizada_en` | INTEGER | Migración 0006. Versión de la foto: cambia la URL para que la tele se entere. NULL = nunca se tocó |
| `agotado_desde` | INTEGER | Migración 0007. Cuándo se marcó "se acabó" |
| `agotado_hasta` | INTEGER | Migración 0007. **Apagado TEMPORAL.** Vuelve solo al pasar este instante |
| `creado_en`, `actualizado_en` | INTEGER NOT NULL | |

> **`activo` y `agotado_hasta` son dos cosas distintas y no se deben mezclar.**
> `activo = 0` es "esto ya no lo vendemos", hasta que alguien lo prenda a mano.
> `agotado_hasta` es "se acabó hoy" y caduca solo. Un producto se puede pedir **solo si
> cumple las dos**: activo y no agotado.

### `historial_disponibilidad`
Registro de los "se acabó" y las restauraciones manuales. Migración 0007.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | INTEGER PK | |
| `codigo_producto` | TEXT NOT NULL | Sin clave foránea, igual que el resto |
| `nombre` | TEXT NOT NULL | **Congelado al registrar**, para que el historial siga legible si se renombra o borra el producto |
| `accion` | TEXT NOT NULL | `AGOTADO` / `RESTAURADO_A_MANO` |
| `ocurrido_en` | INTEGER NOT NULL | |
| `restauracion_programada_en` | INTEGER | A qué hora iba a volver solo. NULL en las restauraciones manuales |
| `fecha_local`, `hora_local`, `jornada_local` | TEXT NOT NULL | Lima |

> **La restauración automática NO escribe una fila**, porque no se ejecuta nada: está
> registrada por adelantado en `restauracion_programada_en` de la fila de `AGOTADO`. Es
> el precio correcto por no tener un proceso que pueda fallar.

### `categorias_producto`

Categorías dinámicas creadas por la migración 0008. Guarda `codigo`, `nombre`,
`va_a_cocina`, `orden`, `activo`, `creado_en` y `actualizado_en`. PLATO, BEBIDA y
PORCION están protegidas contra borrado. Una categoría personalizada solo se borra si
no tiene productos.

## Tablas del módulo de egresos

### `productos_gasto`
Catálogo de gastos frecuentes, editable desde `/gastos/productos`.

| Columna | Tipo | Notas |
|---|---|---|
| `codigo` | TEXT PK | Clave estable |
| `nombre` | TEXT NOT NULL | |
| `emoji` | TEXT NOT NULL | De una lista cerrada (`EMOJIS_GASTO` en `src/lib/egresos.ts`) |
| `categoria` | TEXT NOT NULL | Insumos / Carnes / Verduras / Bebidas / Servicios / Otros |
| `unidad` | TEXT NOT NULL | Unidad por defecto: Litros, Kg, Balón, Unidad… |
| `activo` | INTEGER NOT NULL | |
| `orden` | INTEGER NOT NULL | Orden en la cuadrícula del trabajador |
| `tipo_gasto` | TEXT NOT NULL | `FIJO` / `VARIABLE`. Por defecto `VARIABLE` |
| `creado_en`, `actualizado_en` | INTEGER NOT NULL | |

### `gastos`
Cada compra registrada.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | INTEGER PK | |
| `codigo_producto` | TEXT | **NULL si fue "Otros"** con nombre libre |
| `nombre` | TEXT NOT NULL | **Copiado al registrar** |
| `categoria` | TEXT NOT NULL | **Copiada al registrar** |
| `cantidad` | REAL NOT NULL | Único campo decimal del sistema (1.5 kg) |
| `unidad` | TEXT NOT NULL | **Copiada al registrar** |
| `monto_centavos` | INTEGER NOT NULL | |
| `trabajador` | TEXT NOT NULL | Autodeclarado, sin autenticación |
| `observacion` | TEXT NOT NULL | Cadena vacía si no hay |
| `tipo_gasto` | TEXT NOT NULL | **Copiado y congelado al registrar** |
| `creado_en` | INTEGER NOT NULL | |
| `fecha_local`, `hora_local`, `jornada_local` | TEXT NOT NULL | Lima |

## Relaciones

```
mesas (1) ─────< (N) sesiones_mesa
                        │
                        ├──< comandas ──< items
                        └──< items  (borradores, comanda_id NULL)

productos_carta  ····>  items      (por `codigo`, SIN clave foránea)
productos_gasto  ····>  gastos     (por `codigo_producto`, SIN clave foránea)
```

**Los productos NO tienen clave foránea contra los registros históricos, a propósito.**
Un producto se puede borrar sin romper las ventas ni los gastos viejos, porque cada
registro guarda su propia copia de nombre, precio, categoría y unidad.

## Índices (15)

| Índice | Tabla | Para qué |
|---|---|---|
| `ux_sesiones_abierta_por_mesa` | sesiones_mesa | **Único parcial.** Una sola sesión abierta por mesa |
| `ix_sesiones_abiertas` | sesiones_mesa | Consulta del salón |
| `ix_sesiones_jornada` | sesiones_mesa | Dashboard de ingresos |
| `ix_sesiones_fecha` | sesiones_mesa | Filtros por fecha |
| `ix_comandas_vivas` | comandas | Parcial `WHERE completada_en IS NULL` |
| `ix_comandas_sesion` | comandas | |
| `ix_comandas_en_cocina` | comandas | Consulta caliente de la tele |
| `ix_items_comanda` | items | |
| `ix_items_sesion` | items | |
| `ix_items_platos_pendientes` | items | Parcial, para la tele |
| `ix_productos_carta_lista` | productos_carta | |
| `ux_productos_gasto_nombre` | productos_gasto | Único: no duplicar nombres |
| `ix_productos_gasto_activos` | productos_gasto | |
| `ix_gastos_jornada` | gastos | Panel de egresos |
| `ix_gastos_producto` | gastos | Ranking |

**La consulta de cocina corre cada 3 segundos, 8 horas al día.** Es la más caliente del
sistema. Antes de tocarla, correr `EXPLAIN QUERY PLAN` y confirmar que usa los índices
parciales y no hace un SCAN de `items`.

## Migraciones

| Archivo | Qué hace |
|---|---|
| `0001_esquema.sql` | Esquema base: mesas, sesiones, comandas, items. Siembra las 11 mesas |
| `0002_salida_cocina.sql` | Agrega `comandas.salida_en` |
| `0003_carta_en_base.sql` | Crea `productos_carta` y migra la carta desde el archivo |
| `0004_egresos.sql` | Crea `productos_gasto` y `gastos`. Siembra 10 productos |
| `0005_tipo_gasto.sql` | Agrega `tipo_gasto` a ambas tablas de egresos |
| `0006_foto_actualizada.sql` | Agrega `productos_carta.foto_actualizada_en` |
| `0007_agotado_temporal.sql` | Agrega `agotado_desde` / `agotado_hasta` y crea `historial_disponibilidad` |
| `0008_categorias.sql` | Crea categorías dinámicas, reconstruye productos/items y congela `va_a_cocina` |

**Producción conserva 0001–0007.** La 0008 fue verificada en una copia local y la base
de trabajo se restauró; no se aplicó en remoto ni se desplegó.

`schema.sql` y `seed.sql` en la raíz **no contienen el esquema**: son carteles
indicadores que apuntan a `migrations/`, puestos a propósito para que nadie cree un
esquema duplicado.

---

# 6. Flujo de la aplicación

## Paso 1 — El mesero abre el salón (`/`)

`+page.server.ts` llama a `leerSalon()` y renderiza en el servidor las 11 mesas.

Cada tarjeta muestra: número, sillas, estado por color y cuenta acumulada.
Arriba: la carta vigente y la hora de Lima.

**El estado de cada mesa se DERIVA, no se guarda:**

| Estado | Cómo se determina |
|---|---|
| `LIBRE` | No hay sesión abierta |
| `EN_COCINA` | Hay al menos un plato en `PEDIDO` no anulado |
| `COMIENDO` | Todos los platos están `ENTREGADO` |
| `POR_COBRAR` | `por_cobrar_en` no es NULL (**única marca manual**) |

Sondeo cada 5 s para ver cambios de otros meseros.

## Paso 2 — Selección automática de carta

`src/lib/turno.ts` resuelve qué carta abrir. **Usa `Intl.DateTimeFormat` con
`timeZone: 'America/Lima'`. Está PROHIBIDO usar `getDay()` / `getHours()`** — el
servidor corre en UTC y eso abriría la carta equivocada.

| Día | Hora (Lima) | Carta |
|---|---|---|
| Domingo | cualquiera | `DOMINGOS` (el día manda sobre la hora) |
| Sábado | cualquiera | Sin servicio + elección manual |
| Lunes–Viernes | 11:30 – 18:59 | `TARDE` |
| Lunes–Viernes | 19:00 – 11:29 | `NOCHE` (**cruza medianoche**) |

Existe un botón discreto para cambiar de carta a mano. Ese cambio se guarda en el
celular y **dura hasta las 06:00 del día siguiente** — atado a la jornada, no al día de
calendario, para que no se caiga solo a medianoche en mitad del turno noche.

## Paso 3 — Abrir una mesa (`/mesa/[numero]`)

Tocar una mesa abre la pantalla de tres zonas:

- **Arriba:** lo que ya se pidió, con estado y descripción
- **Al medio:** la carta del turno, en orden alfabético, separada en Platos y Bebidas
- **Abajo, fijo:** total + `Enviar a cocina` · `Agregar bebida` · `Cobrar y cerrar mesa`

**Regla de usabilidad no negociable: tres toques para el flujo principal** —
mesa → plato → enviar.

## Paso 4 — Agregar platos (borrador)

Tocar un plato de la carta llama a `POST /api/mesa/[numero]/items`.

- Si no hay sesión abierta, **se abre una** en esa misma operación
- El item nace en estado `BORRADOR`, con `comanda_id = NULL`
- **La cocina todavía NO lo ve**
- El total de abajo sí lo cuenta, con el aviso *"Incluye lo que todavía no se manda a cocina"*
- Si se toca el mismo plato con la misma nota, **suma cantidad** en vez de crear otro
  renglón (topado en 99)

**El cliente NO manda el `tipo`.** El servidor lo resuelve desde `productos_carta`. Esto
cierra un agujero real: si el cliente pudiera mandarlo, un plato podría entrar como
bebida y no llegar nunca a la cocina.

Tocar un renglón ya anotado abre la hoja de edición: cantidad `−/+`, cinco botones de
notas frecuentes (`sin ají`, `ají aparte`, `sin cebolla`, `para llevar`,
`término medio`) y campo libre.

## Paso 5 — Enviar a cocina

`POST /api/mesa/[numero]/enviar`:

1. Crea una fila en `comandas` con `enviada_en = ahora`
2. Pasa todos los items `BORRADOR` de esa sesión a `PEDIDO`, apuntándolos a la comanda
3. Si la mesa estaba en `POR_COBRAR` y la comanda lleva platos, **limpia `por_cobrar_en`**
   (un pedido tardío devuelve la mesa a `EN_COCINA`)

**El INSERT de la comanda se hace con un `SELECT`, no con `VALUES`**, para que solo
ocurra si la sesión sigue abierta. Cierra la carrera "cobrar mientras otro mesero manda
a cocina", que dejaba platos colgados de una sesión ya cobrada.

**Las bebidas no crean trabajo de cocina.** Suman a la cuenta y nunca aparecen en la tele.

## Paso 6 — La cocina lo ve (`/cocina`)

Sondeo cada 3 segundos a `GET /api/cocina`.

Cada comanda con al menos un plato pendiente es una tarjeta:

- Número de mesa, hora de entrada, **minutos transcurridos**
- Platos con cantidad, y la indicación debajo en otro color
- `(editado)` en rojo si el mesero cambió ese renglón
- Marca `!` de *"este plato lleva indicación"* — para la cocinera que no lee
- Foto del plato si existe el archivo

**Garantías de esta pantalla, verificadas y no negociables:**

- **Jamás muestra precios ni totales**, ni siquiera como campo del JSON que la interfaz
  no dibuje. Hay una lista blanca explícita en el endpoint.
- **Jamás muestra bebidas.**
- **Editar un plato no reinicia el contador ni reordena la tarjeta.**

Color del borde por antigüedad: **verde 0–9 min · ámbar 10–19 · rojo 20+**.

Paginación: 9 tarjetas por página (3×3), rotando cada 12 segundos, con indicador. La
página 1 dura el doble.

**Reloj del servidor en la cabecera.** Si se congela, la tele se durmió — es la señal de
alarma para el cocinero. Es la mitigación de un riesgo declarado por el dueño.

## Paso 7 — El cocinero marca "Salió de cocina"

Único elemento interactivo de la tele. Operable **con el control del televisor**:

- Flechas mueven el foco entre tarjetas (navegación espacial por posición real)
- **Enter/OK** activa; también funciona con clic (Magic Remote de LG usa puntero)
- Contorno de foco **azul cielo**, elegido a propósito porque ninguna antigüedad usa azul
- La rotación automática se pausa ~20 s mientras se navega
- **Ventana de deshacer de ~6 s:** la tarjeta queda gris con *"Salió ✓ · OK para deshacer"*
- La marca se manda al servidor **de inmediato**, no al final de la ventana
- El foco nunca queda perdido: si se salió del tablero, el primer OK solo lo devuelve
  sin marcar nada

**`salida_en` NO es lo mismo que `entregado_en`.** Ver sección 12.

## Paso 8 — El mesero entrega el plato

`POST /api/items/[id]/entregado` pone `entregado_en`. Eso:
- Cierra el plato
- Cuenta para el tiempo de cocina
- **Apaga el parpadeo de olvido**

**Aviso de olvido:** un plato con más de 15 minutos en `PEDIDO` sin entregar **parpadea
en el celular del mesero**. El parpadeo se hace sobre el `outline`, no sobre el
`background-color`, porque animar el fondo borraba el color de estado de la mesa.

## Paso 9 — Cobrar

1. El cliente pide la cuenta → `POST /api/mesa/[numero]/por-cobrar` (marca manual)
2. Ya pagó → `POST /api/mesa/[numero]/cobrar`, con confirmación de un toque

Al cobrar:
- `cerrada_en`, `fecha_local`, `hora_local`, `jornada_local`, `rotacion_ms` y
  `total_centavos` se congelan
- La mesa vuelve a `LIBRE`
- Las comandas vivas se marcan completadas
- **Los platos no entregados se quedan en `PEDIDO` con `entregado_en` NULL.** Está
  prohibido inventar una hora de entrega: falsearía el tiempo de cocina.

Casos especiales:
- **`cancelar`**: el cliente se arrepintió. Borra items → comandas → sesión, en ese
  orden por las claves foráneas. No deja rastro (decisión explícita del dueño).
- **`liberar`**: mesa abierta por error, sin consumo. Si el único plato estaba anulado,
  archiva en cero para que la mesa quede libre.

## Paso 10 — Dashboard e informes

Ver secciones [9](#9-dashboard-de-ingresos) y [10](#10-módulo-de-egresos).

---

# 7. Componentes

Todos en `src/lib/componentes/`. Nombres en español, igual que el resto del código.

| Componente | KB | Responsabilidad |
|---|---|---|
| `TarjetaComanda.svelte` | 24.9 | **El más complejo.** La tarjeta de la tele: foto, platos, minutos, borde por antigüedad, marca de indicación, botón "Salió de cocina", paginación de renglones internos |
| `HojaEditarItem.svelte` | 8.6 | Hoja modal de edición: cantidad, notas frecuentes, campo libre, anular, quitar |
| `FilaItem.svelte` | 6.3 | Renglón de un plato pedido: estado, nota, marca de editado, parpadeo de olvido |
| `Boton.svelte` | 5.6 | Botón base. **Incluye la confirmación de un toque** (`confirmar="..."`) usada en acciones irreversibles |
| `TarjetaMesa.svelte` | 4.4 | Tarjeta de la cuadrícula del salón |
| `SelectorCarta.svelte` | 4.2 | Cambio manual de carta |
| `BarraInferior.svelte` | 4.1 | Barra fija con los tres botones principales. Respeta `safe-area-inset-bottom` |
| `ListaCarta.svelte` | 3.4 | Lista de la carta con pestañas Platos/Bebidas |
| `SelectorCantidad.svelte` | 2.5 | Selector `−/+` grande |
| `BotonesNotas.svelte` | 2.5 | Los cinco botones de notas frecuentes |
| `AvisoSabado.svelte` | 2.5 | Aviso de "hoy no hay servicio" |
| `ChipEstadoMesa.svelte` | 2.2 | Etiqueta de estado |
| `BandaConexion.svelte` | 1.3 | Banda de desconexión, visible desde la puerta en la tele |
| `FotoPlato.svelte` | 1.2 | Pide `/api/fotos/{codigo}?v={foto_actualizada_en}` en **una sola petición** y cae al texto si no hay foto. Marco de proporción **4:3 fija** con `padding-top: 75%` — **no** `aspect-ratio`, que es Chrome 88+ y la tele puede ser más vieja |

## Módulos de lógica (`src/lib/`)

| Archivo | KB | Responsabilidad |
|---|---|---|
| `servidor/consultas.ts` | 70.5 | **Todo el SQL del sistema principal.** El archivo más importante |
| `servidor/consultasEgresos.ts` | 14.0 | Todo el SQL de egresos. **Aislado a propósito** |
| `tipos.ts` | 14.3 | Tipos compartidos del sistema principal |
| `turno.ts` | 9.1 | Zona horaria de Lima, selección de carta, jornada de servicio |
| `estilos/tokens.css` | 8.5 | **Todas las variables de diseño.** Dos escalas: celular y TV |
| `cliente/sondeo.ts` | 7.7 | Polling auto-reparable |
| `cliente/exportarVentas.ts` | 7.1 | Excel de ingresos. Import dinámico de `xlsx` |
| `cliente/exportarGastos.ts` | 5.4 | Excel de egresos. Import dinámico de `xlsx` |
| `formato.ts` | 5.3 | Formateo y **constantes `ETIQUETA_*`** de toda la interfaz |
| `servidor/respuesta.ts` | 5.3 | Sobre de respuesta `ok()` / `falla()` |
| `servidor/db.ts` | 4.0 | Acceso al binding D1, helpers de consulta y lotes |
| `cartaManual.ts` | 3.4 | Override manual de carta, atado a la jornada |
| `estilos/base.css` | 3.2 | Reset y foco visible |
| `tiposEgresos.ts` | 2.5 | Tipos del módulo de egresos |
| `carta.ts` | 2.2 | **Legado.** Datos originales, ya migrados a la base. Conservado como respaldo |
| `tiempo.ts` | 1.9 | Minutos transcurridos, antigüedad |
| `egresos.ts` | 1.6 | `EMOJIS_GASTO`, normalización de códigos |
| `dinero.ts` | 0.9 | Formato de soles |
| `constantes.ts` | 0.8 | Intervalos, límites, notas frecuentes |

## Escalas de diseño

`tokens.css` define **dos escalas**:

- **Celular** (por defecto): fondo claro, alto contraste bajo el sol, objetivos táctiles
  de 48 px mínimo
- **TV** (`[data-escala='tv']`): fondo oscuro, tipografía de 24 px mínimo, nombre de
  plato a 36 px

**La raíz de la escala TV se mide en `vh`, no en `px`** (`1.4815vh` = 16 px sobre 1080).
Esto fue un bug real y grave: con raíz fija en px, en una tele que declara viewport de
1280×720 las cajas se encogían 33 % y las letras no — **en una tarjeta no entraba ni un
plato**. Ver sección 13.

El atributo `data-escala` lo pone **el servidor** en `src/hooks.server.ts` mediante
`transformPageChunk`, no un `onMount`. Así la tele nunca muestra un parpadeo de letra
chica al cargar.

---

# 8. APIs

## Convención de respuesta

**Todas** las respuestas usan el mismo sobre:

```jsonc
// éxito
{ "ok": true, "ahora_ms": 1785942304426, "datos": { /* ... */ } }

// error
{ "ok": false, "ahora_ms": 1785942304426,
  "error": { "codigo": "MESA_CON_CONSUMO", "mensaje": "Esa mesa ya consumió. Tienes que cobrarla." } }
```

- `ahora_ms` es el reloj **del servidor**. Los clientes lo usan para calcular minutos, en
  lugar de confiar en el reloj del celular.
- Los mensajes de error están **en español, dirigidos al usuario final**, no al programador.

## Endpoints del sistema principal (16)

| Método | Ruta | Entrada | Salida | Errores |
|---|---|---|---|---|
| GET | `/api/estado` | — | Las 11 mesas con estado y total | — |
| GET | `/api/carta` | — | `sugerencia` + las 3 cartas | — |
| GET | `/api/cocina` | — | Comandas vivas. **Sin precios ni bebidas** | — |
| GET | `/api/mesa/[numero]` | — | Detalle de la mesa con comandas y borradores | `MESA_NO_EXISTE` |
| POST | `/api/mesa/[numero]/items` | `{carta_id, codigo, cantidad, nota}` | Item creado + resumen | `PRODUCTO_NO_EN_CARTA`, `CARTA_INVALIDA`, `CUERPO_INVALIDO` |
| PATCH | `/api/items/[id]` | `{cantidad?, nota?}` | Item + resumen | `ITEM_NO_EXISTE`, `SESION_NO_ABIERTA` |
| DELETE | `/api/items/[id]` | — | Resumen | `ITEM_NO_ENVIADO` si ya se envió |
| POST | `/api/mesa/[numero]/enviar` | `{}` | Comanda creada | `SIN_BORRADORES`, `SESION_NO_ABIERTA` |
| POST | `/api/items/[id]/entregado` | `{entregado: bool}` | Item + resumen | `ITEM_NO_ENVIADO`, `ITEM_ANULADO` |
| POST | `/api/items/[id]/anular` | `{anulado: bool}` | Item + resumen | `ITEM_YA_ENTREGADO`, `ITEM_NO_ENVIADO` |
| POST | `/api/comandas/[id]/salida` | `{deshacer?: bool}` | `{comanda_id, salida_en}` | `COMANDA_NO_EXISTE`. **Idempotente** |
| POST | `/api/mesa/[numero]/comensales` | `{comensales}` | Resumen | |
| POST | `/api/mesa/[numero]/por-cobrar` | `{}` | Resumen. **Idempotente** | |
| POST | `/api/mesa/[numero]/cobrar` | `{}` | Venta archivada | `MESA_SIN_CONSUMO`, `HAY_BORRADORES` |
| POST | `/api/mesa/[numero]/cancelar` | `{}` | Mesa liberada. **Idempotente** | |
| POST | `/api/mesa/[numero]/liberar` | `{}` | Mesa liberada. **Idempotente** | `MESA_CON_CONSUMO` |

## Endpoints de la carta (3)

| Método | Ruta | Entrada | Notas |
|---|---|---|---|
| POST | `/api/productos` | `{nombre, precio_centavos, carta_id, tipo}` | El `codigo` **lo genera el servidor**; el que mandes se ignora |
| PATCH | `/api/productos/[codigo]` | `{nombre, precio_centavos, carta_id, tipo, activo}` | **Exige todos los campos**, no es parcial |
| POST | `/api/productos/[codigo]/activo` | `{activo: bool}` | Activar/desactivar (indefinido) |
| DELETE | `/api/productos/[codigo]` | — | No rompe ventas viejas |

## Endpoints de fotos (3)

| Método | Ruta | Notas |
|---|---|---|
| GET | `/api/fotos/[codigo]` | **Devuelve BYTES, no el sobre JSON.** Es la única API que lo hace. 200 con `Cache-Control: public, max-age=31536000, immutable` + ETag; **404 con `no-store`** |
| PUT | `/api/productos/[codigo]/foto` | Cuerpo = la imagen. Solo `PLATO`, solo jpeg/png/webp, máximo 300 KB. Escribe `foto_actualizada_en` |
| DELETE | `/api/productos/[codigo]/foto` | Idempotente. También actualiza `foto_actualizada_en`, para que la tele se entere |

> **Por qué el 404 va con `no-store` y el 200 con un año:** un "no hay foto" deja de ser
> cierto en cuanto alguien sube una. Cachearlo como inmutable dejaba la pantalla de carta
> diciendo "este plato todavía no tiene foto" para siempre. **Fue un defecto real,
> encontrado y corregido.**

## Endpoints de agotado temporal (2)

| Método | Ruta | Notas |
|---|---|---|
| POST | `/api/productos/[codigo]/agotado` | Marca "se acabó" por `HORAS_AGOTADO`. **Volver a marcarlo REINICIA el contador.** Rechaza si el producto está inactivo |
| DELETE | `/api/productos/[codigo]/agotado` | "Ya llegó": lo devuelve antes de tiempo. Idempotente |

**No existe endpoint de restauración automática, y no debe existir.** Ver sección 12.

## Endpoints de categorías (4)

| Método | Ruta | Notas |
|---|---|---|
| GET | `/api/categorias` | Activas, por orden, con conteo de productos |
| POST | `/api/categorias` | Crea nombre, destino de cocina y código estable |
| PATCH | `/api/categorias/[codigo]` | Cambia nombre, orden y destino de pedidos futuros |
| DELETE | `/api/categorias/[codigo]` | Solo personalizadas sin productos |

## Endpoints del dashboard de ingresos (1)

| Método | Ruta | Query | Salida |
|---|---|---|---|
| GET | `/api/ventas` | `desde`, `hasta`, `turno` | `{filtros, fecha_hoy, hora_local, sugerencia_turno, ventas[], estadisticas}` |

`estadisticas` contiene: `total_centavos`, `pedidos`, `ticket_promedio_centavos`,
`unidades_vendidas`, `ventas_por_turno`, `ventas_por_categoria`,
`ventas_por_hora`, `ranking`, `tiempos_cocina`, `rotacion_promedio_ms`,
`rotacion_por_mesa`.

## Endpoints de egresos (5)

| Método | Ruta | Entrada | Notas |
|---|---|---|---|
| GET | `/api/gastos/inicio` | — | `{productos, trabajadores, hora_local}`. Lo que necesita la pantalla del trabajador |
| POST | `/api/gastos` | `{codigo_producto, nombre_otro?, cantidad, monto_centavos, trabajador, unidad?, observacion?}` | **`codigo_producto: null` + `nombre_otro`** para "Otros" |
| GET | `/api/gastos` | `desde`, `hasta` | Panel: `{filtros, fecha_hoy, hora_local, jornada_hoy, gastos[], estadisticas}` |
| POST | `/api/gastos/productos` | `{nombre, emoji, categoria, unidad, tipo_gasto}` | El emoji debe estar en `EMOJIS_GASTO` |
| PATCH | `/api/gastos/productos/[codigo]` | Todos los campos | |
| POST | `/api/gastos/productos/[codigo]/activo` | `{activo: bool}` | |
| DELETE | `/api/gastos/productos/[codigo]` | — | No rompe gastos viejos |

**Deduplicación:** `POST /api/gastos` devuelve **el mismo registro** si llega un gasto
idéntico (mismo producto, monto y trabajador) en una ventana corta. Verificado: el
segundo envío devuelve el mismo `id`, no crea una copia.

## Validaciones transversales

- Cantidad entera positiva, topada en 99 (items) — `cantidad` REAL en gastos
- Descripciones y nombres con largo máximo
- **Todo el SQL parametrizado.** No hay concatenación de valores en ninguna consulta
- Se valida en el servidor **aunque el cliente ya haya validado**

---

# 9. Dashboard de ingresos

**Ruta:** `/ventas` · **Endpoint:** `GET /api/ventas` · **Estado: en producción**

## Principio

**Solo lectura.** No registra nada. Se alimenta exclusivamente de las sesiones cerradas
por el botón "Cobrar y cerrar mesa". No existe formulario de registro manual y no debe
existir.

## Reglas de cálculo — verificadas ejecutando

**Agrupa por `jornada_local`, no por `fecha_local`.** La jornada corta a las 06:00: lo
cobrado entre medianoche y las 5:59 cuenta para el día anterior.

**Los items anulados quedan FUERA de todo:** total, promedios, ranking, detalle y Excel.
Decisión explícita del dueño: *"si el mesero lo canceló, para la contabilidad ese plato
nunca existió."*

**Las ventas de S/ 0.00 no cuentan como pedido** ni entran al ticket promedio. Existen
legítimamente: una mesa cuyo único plato se anuló y se soltó con "Liberar mesa" se
archiva en cero.

**El turno sale de `items.carta_id`, no de la hora.** Tres buckets: `TARDE`, `NOCHE`,
`DOMINGOS`.

## La distinción fina del tiempo de cocina

`items.entregado_en − items.enviado_en`, solo de items **no anulados y con las dos
marcas presentes**.

**Un plato cobrado sin marcarse entregado se SALTA, no cuenta como cero.** Si contara
como cero, un olvido del mesero hundiría el promedio y el número mentiría.

Pero ese mismo plato **sí cuenta en el ranking de ventas**, porque se vendió y se cobró.
La distinción es: *"se vendió"* ≠ *"sé cuánto tardó"*. Está verificada con datos.

## Contenido

Panel superior (fecha, hora del servidor, turno, total, pedidos) · registro cronológico
con lo más reciente arriba y detalle desplegable · estadísticas · ranking por producto ·
tiempos de cocina por plato · rotación de mesa · gráficas SVG · filtros por fecha, rango
y turno (aplicados **en el servidor**) · exportación a Excel.

Sondeo cada 30 segundos.

---

# 10. Módulo de egresos

**Rutas:** `/gastos`, `/gastos/panel`, `/gastos/productos`
**Estado: en producción, verificado el 6 de agosto de 2026**

> El brief original decía "aunque todavía no esté implementado". Ya lo está y ya está
> publicado. Este apartado describe **lo implementado y verificado**, no el diseño teórico.

## Decisión de arquitectura

Es un **módulo independiente**, no una aplicación aparte:

- Tablas propias (`gastos`, `productos_gasto`)
- Rutas propias
- **SQL propio en `consultasEgresos.ts`** — no comparte una sola consulta con ventas
- Se puede borrar entero sin tocar nada más

Pero **vive en el mismo proyecto y el mismo despliegue**, porque el dueño quiere después
un panel ejecutivo que compare ingresos contra egresos, y eso solo es barato si
comparten base de datos.

## `/gastos` — el trabajador

El usuario está **en el mercado, apurado**, y **algunos no leen ni escriben bien**.

- **Tres pasos:** producto → cantidad → monto. Objetivo: menos de 15 segundos
- **La unidad NO se elige**: cada producto trae la suya (aceite→Litros, gas→Balón)
- **Emojis grandes**, no fotos. Se reconocen igual de rápido y funcionan desde el día uno
- Botones de **56 px** (más que los 48 px del resto de la app)
- Teclado numérico para cantidades y montos
- **"Otros"** con texto libre: la válvula de escape para lo que no esté en la lista

**Identificación sin contraseña:** la primera vez pide el nombre; se guarda en el
celular y nunca más se pregunta. La lista de trabajadores **se arma sola**. Es
declaración voluntaria, **no autenticación** — sirve para organizar, no para auditar.

**Deduplicación en los dos lados:** el botón se bloquea antes del primer `await`, y el
servidor devuelve el registro existente si llega un duplicado. Con mal internet la gente
toca dos veces siempre.

## `/gastos/productos` — administración

Agregar, editar, activar/desactivar y borrar. El emoji se elige de una lista cerrada
(`EMOJIS_GASTO`), no se escribe: un campo libre para emojis es una trampa.

**Los diez productos sembrados:** Aceite 🫒 · Atún 🐟 · Pollo 🍗 · Carne 🥩 ·
Verduras 🥬 · Arroz 🍚 · Gaseosas 🥤 · Gas 🔥 · Condimentos 🧂 · Otros ➕

## Fijo vs Variable

Cada producto tiene `tipo_gasto`: `FIJO` o `VARIABLE`. Por defecto todo es `VARIABLE`
salvo el Gas, que nace `FIJO`. Todos son editables.

**El tipo se COPIA y se CONGELA en el gasto al registrarlo.** Está prohibido deducirlo
con un JOIN contra `productos_gasto`.

Motivo: si el dueño reclasifica el gas en marzo, **los gastos de enero deben seguir
contando como FIJO**. Con un JOIN, un solo cambio le reescribiría el histórico entero.

**Verificado con datos:** tras reclasificar el gas a VARIABLE, el gasto histórico siguió
en FIJO (6000) y el gasto nuevo llegó como VARIABLE. Las dos mitades del comportamiento
correcto.

El panel muestra el desglose con porcentajes: *"Fijos S/60.00 (51%) · Variables S/57.50 (49%)"*.
Ese número le dice **cuánto tiene que vender para no perder**.

## `/gastos/panel`

Total, cantidad, promedio · tabla cronológica con detalle · por categoría · por
trabajador · por hora · **ranking ordenado por DINERO** (título: *"En qué se va la
plata"*) · gráficas SVG · filtros por fecha y rango · Excel de cinco hojas.

**El ranking va por dinero, no por cantidad.** Comprar 10 kilos de arroz no es "más
gasto" que un balón de gas que cuesta el doble.

**La pantalla del trabajador no muestra nada de esto.** Ni etiquetas de tipo, ni totales.

---

# 11. Convenciones del proyecto

## Idioma

**Todo el código está en español.** Nombres de archivo, variables, funciones, tablas,
columnas, comentarios y textos de interfaz. No mezclar inglés.

Los textos de usuario van en **español peruano conversacional**:
*"Esa mesa ya consumió. Tienes que cobrarla."*, no *"Error: table has consumption"*.

## Nombres

- **Datos: `snake_case`** — `total_centavos`, `jornada_local`, `codigo_producto`
- **Código TypeScript: `camelCase`** — `leerSalon`, `cancelarPedido`
- **Componentes: `PascalCase.svelte`** — `TarjetaComanda.svelte`
- **Constantes SQL: `SQL_MAYUSCULAS`** — `SQL_COCINA`, `SQL_BORRAR_BORRADORES`
- **Etiquetas de interfaz: `ETIQUETA_*`** en `formato.ts`

## Estructura

```
src/
  lib/
    componentes/     ← componentes .svelte reutilizables
    servidor/        ← código que SOLO corre en el servidor (SQL, DB)
    cliente/         ← código que SOLO corre en el navegador
    estilos/         ← tokens.css y base.css
    *.ts             ← lógica compartida
  routes/
    api/             ← endpoints
    [pantalla]/      ← +page.svelte + +page.server.ts
migrations/          ← el esquema, numerado
docs/                ← documentación
static/fotos-platos/ ← imágenes de platos
```

## Patrones obligatorios

**1. Un solo `ahora` por petición, pasado explícitamente.**
NUNCA un reloj en variable de módulo: en Cloudflare conviven varias peticiones en el
mismo isolate y se pisan entre sí en cada `await`. Este bug ya existió y costó
reconciliar 81 sitios de llamada.

**2. Todo el SQL en `consultas.ts` / `consultasEgresos.ts`.**
Los endpoints validan y llaman. Nunca escriben SQL.

**3. Los registros históricos copian sus datos.**
`items` copia nombre y precio. `gastos` copia nombre, categoría, unidad y tipo. **Editar
un producto no puede reescribir el pasado.** Es la regla más importante del proyecto y
está verificada en cada módulo.

**4. Estados derivados, no guardados.**
`EN_COCINA` y `COMIENDO` se deducen de los platos. Solo `POR_COBRAR` y `LIBRE` son
marcas manuales. Nada que pueda desincronizarse.

**5. Cero `setInterval`.** Solo cadenas de `setTimeout` que se re-arman.

**6. Cero audio.** El dueño lo descartó. Hay comentarios en el código que lo prohíben
explícitamente.

**7. Idempotencia en las operaciones repetibles.** Con mal internet la gente toca dos
veces. `por-cobrar`, `cancelar`, `liberar`, `salida` y el registro de gastos lo soportan.

**8. `prefers-reduced-motion` respetado** en toda animación.

## Criterio de terminado

Una tarea no está lista hasta que:

1. `npm run revisar` da **0 errores y 0 advertencias**
2. `npm run build` termina con **exit 0**
3. Se probó **en el navegador**, no solo compilando
4. La base local quedó limpia
5. El servidor se detuvo

---

# 12. Decisiones técnicas

## Por qué Cloudflare Pages

Ver [sección 4](#4-tecnologías). Resumen: Vercel gratuito prohíbe uso comercial; Render
y Fly tienen arranque en frío de ~50 s. Cloudflare no tiene ninguno de los dos problemas.

## Por qué polling y no WebSockets

Ver [sección 3](#3-arquitectura). La tele se duerme; un socket se cae en silencio, un
`fetch` se auto-repara.

## Por qué SvelteKit y no React

Bundle. Los nodos de ruta actuales pesan entre 5 y 25 KB. Con React serían 3–5× más, en
un Android de gama media y un Chromium viejo.

## Por qué target ES2018 y polyfills a mano

El navegador de smart TV puede ser anterior a Chrome 85. Se verificó que el paquete
servido usaba `replaceAll` (Chrome 85), `Object.fromEntries` (73), `queueMicrotask` (71)
y `globalThis` (71).

**El caso grave era `String.prototype.replaceAll`:** lo usa el armador de plantillas de
Svelte 5, o sea que corre al montar **cualquier** componente. En una tele anterior a
Chrome 85, el HTML del servidor se pintaba, la hidratación reventaba, y **el tablero se
quedaba congelado para siempre** con las comandas del instante de la carga: reloj
parado, minutos que no avanzan, tarjetas que no desaparecen. **Es peor que una pantalla
en blanco, porque parece que funciona.**

Se escribieron ~30 líneas de polyfill a mano en `src/app.html` en vez de agregar
`@vitejs/plugin-legacy` + `core-js`.

## La "jornada de servicio" (corte a las 06:00)

**El problema:** el turno noche puede cerrar cuentas pasada la medianoche. Sin este
concepto, esa venta se archiva con la fecha del día siguiente: el martes por la noche
aparece incompleto y el miércoles arranca con una venta fantasma.

**La solución:** `jornada_local`. Todo lo cobrado entre 00:00 y 05:59 cuenta para el día
anterior.

**Restricción crítica:** la jornada se usa para **archivar y agrupar**, y para la
vigencia del cambio manual de carta. **NUNCA para elegir la carta** — ahí manda el día
de calendario. Si se mezclaran, un domingo a las 00:30 la app creería que sigue siendo
sábado y diría "hoy no hay servicio".

Se guardan **las tres cosas**: `fecha_local`, `hora_local` y `jornada_local`. No se
pierde información.

## Los tres timestamps que NO hay que confundir

Es la distinción conceptual más importante del sistema:

```
items.entregado_en      → el MESERO dejó el plato en la mesa.
                          Cierra el plato, cuenta para el tiempo de cocina
                          y APAGA el parpadeo de olvido en el celular.

comandas.completada_en  → caché derivada: ya no quedan platos vivos.

comandas.salida_en      → el COCINERO dice, desde la tele, que la comanda
                          salió de su cocina. Apaga la tarjeta y NADA MÁS.
```

**Un plato puede haber salido de la cocina y seguir sin llegar a la mesa.** Ese es justo
el caso que el aviso de olvido debe seguir cazando. **Si alguien unifica estas marcas,
rompe la función que el dueño considera más importante.**

## Precios y nombres congelados en el histórico

Cada `item` y cada `gasto` guarda su propia copia. Cambiar un precio en la carta **no
mueve ninguna venta pasada**. Borrar un producto **no rompe** los registros que lo
usaron. Por eso no hay claves foráneas entre productos e históricos.

## `anulado` es una marca, no un estado

Anular un plato lo saca de la cuenta, de la tele y del aviso de olvido, **pero no lo
borra**: queda en el detalle con `anulado = 1`. El ciclo del plato sigue teniendo dos
estados, no tres.

## Cancelar un pedido borra sin rastro

Decisión explícita del dueño, contra la recomendación de registrarlo como pérdida. Se le
advirtió que así no podrá medir cuánto le cancelan al mes y eligió esto igual. **Si
alguna vez cambia de opinión**, el cambio es archivar en cero en vez de borrar — el
mismo camino que ya usa `liberarMesa`.

## Sin autenticación

Decisión explícita y repetida del dueño. Cualquiera con el enlace entra a cualquier
pantalla, incluidos los dashboards de dinero y la edición de precios. Se le advirtió del
riesgo más de una vez. Dijo que pondrá claves más adelante, cuando entre "algo más
delicado".

## El Excel se genera en el navegador

`xlsx` pesa 416 KB. Si entrara al bundle del servidor o de una ruta, **lo descargarían
también la tele de cocina y los celulares de los meseros**, que nunca exportan nada.

Se usa `await import('xlsx')` dentro del manejador del botón. **Verificado:** ningún
nodo de ruta referencia ese trozo; solo dos envoltorios de 3 y 5 KB.

## Sin librería de gráficas

Las gráficas son SVG escrito a mano. Son barras simples; una librería agregaría peso y
una dependencia que mantener.

## Fotos en R2, subidas desde el celular

**Esto reemplaza la decisión anterior.** Antes las fotos eran archivos estáticos que el
dueño copiaba a `static/fotos-platos/` y publicaba con un despliegue completo. En la
práctica eso significó **cero fotos cargadas**: era demasiado incómodo.

Ahora se suben desde el celular y van a **R2**. Se activó precisamente porque el volumen
es fijo y chico —unas 30 fotos, una por plato, que se reemplazan y no se acumulan— y
entra de sobra en los 10 GB gratis.

**La imagen se achica en el navegador, NO en el servidor.** Una foto de celular pesa
entre 3 y 8 MB; sin achicarla, el mesero espera medio minuto y la tele tiene que bajar
esos megas por el wifi del restaurante.

## Por qué la URL de la foto lleva `?v=`

Una imagen ya cargada en pantalla **no se vuelve a pedir sola**. Las cabeceras de caché
dicen qué hacer *cuando* el navegador pide algo, pero no hacen que lo pida. La tele queda
ocho horas encendida sin recargar: sin esto, cambiar una foto no llegaba nunca.

Se intentó primero **remontar la imagen cada minuto** con una clave de tiempo. Se probó y
**falló**: aparecían imágenes a medio cargar, la geometría de la tarjeta cambiaba y los
renglones saltaban. Se revirtió.

La solución que sí funciona: la URL lleva `?v={foto_actualizada_en}`. Al cambiar la foto
cambia la URL, así que el navegador la pide sola — y **solo esa imagen**. Verificado: al
cambiar un plato presente en tres tarjetas, cambiaron exactamente esas tres y la
geometría del resto quedó idéntica.

## La restauración del "se acabó" se CALCULA, no se ejecuta

**No hay tarea programada, ni temporizador, ni proceso que despierte a las 3 horas.**

Dos razones. La primera, práctica: **Cloudflare Pages no tiene tareas programadas** — los
cron triggers son de Workers, no de Pages. La segunda, de diseño: no hacen falta.

Se guarda `agotado_hasta` y cada consulta compara con el `ahora` de la petición:

```
disponible = activo = 1  Y  (agotado_hasta IS NULL  O  agotado_hasta <= ahora)
```

Ventajas sobre un proceso programado:

- No hay nada que pueda fallar, colgarse o dejar de correr
- **No puede desincronizarse entre aparatos**, porque no hay estado que sincronizar
- A la hora exacta el plato **está** disponible, lo mire alguien o no

Es el mismo patrón que ya usan los estados de mesa: `EN_COCINA` y `COMIENDO` se deducen,
no se guardan. **Si alguien agrega un barrido de productos vencidos, se salió del
diseño.**

---

# 13. Problemas conocidos

## Riesgos abiertos (los más importantes)

**1. NUNCA se ha probado en la smart TV real ni en un celular de mesero real.**
Todo lo verificado fue en la computadora del dueño y en un navegador de escritorio
redimensionado. **Este es el riesgo más alto del proyecto.**

**2. La tecla OK del control no se pudo verificar.**
Las teclas sintéticas del entorno de pruebas no producen la activación nativa de un
botón — se comprobó con un botón de control en una página limpia: no recibió ni la tecla
ni el clic. Las flechas sí llegan y mueven el foco, y el clic con puntero sí funciona
(cubre el Magic Remote de LG). **Falta probar el OK en un control real.**

**3. Tamaño de la foto en la tele.**
El marco tiene proporción **4:3 fija** y mide 89,64 px de alto a 1280×720 y 133,94 px a
1920×1080, igual para toda foto sea cual sea su forma de origen. Para el dueño en un
monitor se ve bien. **Para la cocinera que no lee, parada a 2 metros, sigue por
verificar.** Si no distingue los platos de un vistazo, hay que agrandarla bastante.

**3b. Las porciones no llevan foto.**
Decisión explícita del dueño. En la tele salen como texto. Si la cocinera que no lee
tiene problemas con eso, hay que revisar la decisión con él — no cambiarla por cuenta
propia.

**4. La tele puede dormirse.**
Riesgo declarado por el dueño. Mitigación implementada: el reloj del servidor en la
cabecera deja de avanzar si se congela. Plan B previsto: Chromecast o Fire Stick.

## Bugs conocidos

**Ninguno abierto.**

### El "1 de 2" de la tele NO es un bug — no lo persigas

La versión anterior de este documento lo listaba como defecto cosmético. **Se investigó a
fondo el 6 de agosto de 2026 y no se pudo reproducir.**

Se midió sobre el DOM real a **1280×720 y 1920×1080**, con tableros de 1 a 9 tarjetas, de
2 a 7 platos, con notas y sin notas. En todos los casos el indicador apareció **solo**
cuando el contenido de verdad no entraba.

También se descartó la sospecha del redondeo: se corrió el mismo algoritmo con los
enteros de `offsetTop`/`offsetHeight` (los que usa el código) contra los valores exactos
de `getBoundingClientRect()`, y **el número de páginas coincidió siempre**. De hecho el
redondeo sesga hacia *menos* páginas, no más.

Lo que sí pasa, y explica el reporte original: cuando una tarjeta se parte, la página 1
puede quedar con **hueco visible en blanco** — por ejemplo dos platos ocupando 112 px en
una ventana de 180 px. Se ve espacio vacío *y* dice "1 de 2", así que parece mentira. No
lo es: el siguiente plato lleva bloque de nota y mide 79 px, que no entran en los 68 que
sobran. El corte es correcto y además es el óptimo.

Quien lo reportó verificó que ningún plato quedaba invisible y concluyó "todos caben".
Son dos cosas distintas: todos los platos *se ven en algún momento* de la rotación, pero
no *caben a la vez*.

**`TarjetaComanda.svelte` no necesita arreglo aquí.**

## Limitaciones de diseño (deliberadas)

- **Sin autenticación.** Cualquiera con el enlace ve todo.
- **`trabajador` en gastos es autodeclarado**, no verificable.
- **Sin modo offline.** Si falla el envío, se muestra el error y **se conserva lo que el
  usuario escribió** para que reintente. No hay cola local.
- **Se archiva una venta de S/ 0.00** en un caso legítimo: mesa cuyo único plato se anuló
  y se soltó con "Liberar mesa". Es distinguible (total 0 y todos los items anulados).
- **La carta manual dura hasta las 06:00** del día siguiente, no indefinidamente.

## Trampas del entorno (Windows) — esto ahorra horas

```powershell
# Node es PORTÁTIL, no está en Program Files. Antes de cualquier npm/npx:
$env:Path = "C:\dev\node-portable;" + $env:Path
```

| Trampa | Solución |
|---|---|
| La política de ejecución de PowerShell es `Restricted`: los `.ps1` no corren | Usar **`npx.cmd`** en vez de `npx`, o `powershell -ExecutionPolicy Bypass -File`. Por eso existe `desplegar.cmd` |
| Rutas con corchetes (`src/routes/mesa/[numero]/`) dan falso negativo | Usar **`-LiteralPath`** en PowerShell |
| Wrangler pide confirmación y cuelga el shell no interactivo | `$env:CI = "true"` |
| **Vite dev escucha en `localhost` (IPv6)** | `http://127.0.0.1:5173` **falla**. Usar `localhost` |
| Cambiar el `database_id` deja la base D1 local **sin tablas** (todo responde 500) | `npm run base:local` |
| PowerShell corrompe emojis y tildes al mandar JSON | Enviar el cuerpo como bytes UTF-8 explícitos |
| `wrangler login` y cualquier generador interactivo **cuelgan** | Nunca ejecutarlos desde un agente |

## Pendientes operativos del dueño

Ya no queda nada por desplegar. Lo que falta es de él, no del código:

1. **Tomar y subir las fotos** de los 24 platos, desde su celular en `/carta`
2. **Probar en la tele real**, 4 horas seguidas. Confirmar sobre todo la **tecla OK** del
   control, que sigue sin verificarse
3. **Probar en un celular de mesero real**
4. **Terminar de cargar su carta real.** Al 6 de agosto tenía 49 productos en producción,
   mezcla de los 39 sembrados y los suyos
5. **Correr un servicio completo en paralelo con las comanderas de papel**, cuadrando al
   cierre. **No botar el papel hasta que ese día cuadre.**
6. **Entregarle el sistema al equipo.** Ese día deja de ser cierto el aviso de la
   sección 2 y hay que volver a tratar producción con cuidado.

---

# 14. Roadmap

## Ya terminado y desplegado (era la prioridad 1 y 2 de la mañana)

| Qué | Estado |
|---|---|
| Desplegar el módulo de egresos | ✅ Hecho y verificado |
| Subir imágenes desde la app | ✅ Hecho, con R2 en vez de la base |
| Arreglar el indicador "1 de N" | ✅ Investigado: **no era un bug**. Ver sección 13 |
| "Se acabó" con restauración automática | ✅ Hecho y verificado |

## Prioridad 1 — Construido localmente, pendiente de prueba visual y publicación

Las dos órdenes se ejecutaron en orden. No se desplegaron.

| # | Qué | Orden de trabajo |
|---|---|---|
| 1 | **Categorías configurables ("Porciones")** | ✅ Código y API verificados; falta visual móvil |
| 2 | **Marcar "se acabó" desde la pantalla del mesero** | ✅ Código y API verificados; falta prueba de dos pestañas |

**La 1 es la tarea más delicada del proyecto:** reconstruye la tabla `items`, porque
SQLite no permite modificar un `CHECK` de otra forma. Conviene hacerla **ahora**, mientras
producción casi no tiene ventas; con meses de datos encima es mucho más riesgosa.

La regla escondida ya se separó: estado de mesa, olvido, borradores, comanda completada y
tablero de cocina usan el `va_a_cocina` congelado. `tipo === 'PLATO'` quedó únicamente en
la función de fotos, por decisión del dueño.

**La 2 cambia algo ya publicado:** hoy un producto agotado desaparece de la carta del
mesero; pasará a verse tachado. Es lo que pide el dueño y es mejor —si desaparece, el
mesero no sabe si se acabó o lo borraron.

## Prioridad 2 — Cuando haya datos reales

| # | Qué | Notas |
|---|---|---|
| 3 | **Probar en la tele y celulares reales** | El riesgo más alto sigue sin verificar |
| 4 | **Agrandar la foto en la tele** | Solo después de verlo en la tele real |
| 5 | **Revisar las 3 horas del "se acabó"** | El Turno Tarde dura 7½ h, así que 3 h puede devolver un plato dentro del mismo turno. Se cambia en `HORAS_AGOTADO` |

## Prioridad 3 — Cuando haya datos reales

| # | Qué | Notas |
|---|---|---|
| 7 | **Dashboard ejecutivo** ingresos vs egresos | La arquitectura ya lo permite: misma base, misma jornada |
| 8 | **Autenticación** | El dueño dijo que la pondrá "cuando entre algo más delicado" |
| 9 | Inventario y descuento de stock | Declarado como visión, no pedido |
| 10 | Proveedores, alertas, varios locales | Idem |

## Explícitamente descartado

- Fotos de comprobantes de gasto (evaluado y rechazado)
- Métodos de pago
- Boleta impresa
- División de cuenta
- Modo offline con cola local

---

# 15. Estado del código

## Estructura completa

```
SABORES ANDINOS/
├── docs/HANDOFF.md          ← este documento
├── README.md                   ← guía de despliegue para el dueño
├── desplegar.cmd               ← atajo que sortea la política de PowerShell
├── desplegar.ps1               ← script de despliegue completo
├── package.json                ← 1 dependencia de producción (xlsx)
├── svelte.config.js            ← adapter-cloudflare
├── vite.config.ts              ← target ES2018
├── wrangler.toml               ← binding D1 + nodejs_compat
├── schema.sql, seed.sql        ← carteles indicadores, NO son el esquema
├── migrations/
│   ├── 0001_esquema.sql             base + 11 mesas
│   ├── 0002_salida_cocina.sql       comandas.salida_en
│   ├── 0003_carta_en_base.sql       productos_carta + migración de la carta
│   ├── 0004_egresos.sql             gastos + productos_gasto + 10 sembrados
│   ├── 0005_tipo_gasto.sql          tipo_gasto FIJO/VARIABLE
│   ├── 0006_foto_actualizada.sql    productos_carta.foto_actualizada_en
│   └── 0007_agotado_temporal.sql    agotado_desde/hasta + historial_disponibilidad
├── static/fotos-platos/
│   └── COMO-PONER-FOTOS.txt    ← LEGADO. Las fotos ya no van aquí, van a R2
├── docs/
│   ├── CONTRATO.md             ← FUENTE DE VERDAD TÉCNICA
│   ├── HANDOFF.md              ← este documento (onboarding de ingeniería)
│   ├── DESPLIEGUE.md           guía de instalación y despliegue
│   ├── COMO-SE-USA.md          guía para el equipo
│   ├── BRIEFING-PARA-OTRO-AGENTE.md   puntero a HANDOFF (histórico)
│   ├── README.md              índice de la documentación
│   ├── estado/                ESTADO-*.md — estado por función
│   └── historial/             TAREA-CODEX-*.md y PROMPT-CODEX-FOTOS.md
│                              (órdenes de trabajo ya COMPLETADAS)
└── src/
    ├── app.html                ← polyfills ES5 para smart TV
    ├── app.css, app.d.ts
    ├── hooks.server.ts         ← pone data-escala="tv" en /cocina
    ├── lib/                    ← ver sección 7
    └── routes/                 ← 8 páginas, 24 endpoints
```

## Rutas de página (8)

| Ruta | Módulo | Estado |
|---|---|---|
| `/` | Salón | Producción |
| `/mesa/[numero]` | Toma de pedido | Producción |
| `/cocina` | Smart TV | Producción |
| `/carta` | Carta editable | Producción |
| `/ventas` | Dashboard de ingresos | Producción |
| `/gastos` | Registro de gastos | Producción |
| `/gastos/panel` | Panel de egresos | Producción |
| `/gastos/productos` | Productos de gasto | Producción |

**Las ocho están en producción.** Verificadas respondiendo 200 el 6 de agosto de 2026.

Ojo con una: **a `/gastos` no se llega tocando desde ninguna pantalla.** Las tres
pantallas de gastos se enlazan entre ellas, pero nada desde afuera entra al grupo. Hay que
escribir la dirección o guardarla como marcador. Si el dueño quiere que los trabajadores
la encuentren solos, falta un botón en el salón.

## Endpoints (29)

Ver [sección 8](#8-apis) para el detalle. Resumen por grupo:

- **Sistema principal (16):** estado, carta, cocina, mesa, items, comandas, cobro
- **Carta (4):** productos y activo
- **Fotos (3):** ver, subir, borrar
- **Agotado temporal (2):** marcar, restaurar a mano
- **Ingresos (1):** ventas
- **Egresos (5+):** gastos, inicio, productos

## Historia del código por fases

| Fase | Qué se creó | Estado |
|---|---|---|
| **Etapa 1** | Esquema, salón, mesa, cocina, cobro, componentes base, tokens | Producción |
| **Salió de cocina** | `0002`, botón con control remoto, `TarjetaComanda` reescrita | Producción |
| **Cancelar pedido** | `/api/mesa/[numero]/cancelar`, `cancelarPedido()` | Producción |
| **Carta editable** | `0003`, `/carta`, `/api/productos/*`, `FotoPlato` | Producción |
| **Dashboard ingresos** | `/ventas`, `/api/ventas`, `exportarVentas.ts`, dependencia `xlsx` | Producción |
| **Egresos** | `0004`, `0005`, 3 pantallas, `consultasEgresos.ts`, `exportarGastos.ts`, `egresos.ts`, `tiposEgresos.ts` | Producción |
| **Fotos en R2** | `0006`, bucket R2, `/api/fotos/*`, subida en `/carta`, `FotoPlato` simplificado | Producción |
| **Agotado temporal** | `0007`, `historial_disponibilidad`, `/api/productos/*/agotado`, botones en `/carta` | Producción |
| **Categorías configurables** | `0008`, `categorias_producto`, interfaz y ventas dinámicas | Local, no desplegado; visual pendiente |
| **Agotado desde el mesero** | Pulsación larga y carta dentro del sondeo de mesa | Local, no desplegado; dos pestañas pendientes |

## Archivos que se tocan casi siempre

- `src/lib/servidor/consultas.ts` (70.5 KB) — el corazón del sistema
- `src/lib/tipos.ts` (14.3 KB)
- `src/lib/formato.ts` — cada etiqueta nueva
- `src/lib/estilos/tokens.css` — cada color o tamaño nuevo

---

# 16. Recomendaciones

## Antes de escribir una sola línea de código

### 1. Consulta `docs/CONTRATO.md` — pero NO lo leas de corrido

Son ~88 KB y 1610 líneas, y **es la fuente de verdad técnica**. Contiene el esquema
comentado, los tipos, el contrato de cada endpoint, los tokens de diseño y un registro de
auditoría con 28 defectos corregidos durante el diseño, con la explicación de por qué cada
decisión es como es.

> **Si eres un agente de IA: no lo leas entero.** Una sesión de este proyecto se quedó sin
> contexto haciendo exactamente eso, antes de escribir la primera línea de código. Búscale
> por texto solo las secciones que tu tarea toca.

**Muchas cosas que parecen raras están así por una razón documentada.** Antes de
"arreglar" algo, busca si el contrato explica por qué está así. El "1 de 2" de la tele es
el ejemplo perfecto: figuró como bug durante semanas y no lo era.

### 2. Levanta el sistema y úsalo

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
cd "C:\dev\nexo-restaurant"
npm install
npm run base:local
npm run dev
```

Abre `http://localhost:5173` (**`localhost`, no `127.0.0.1`**) y toma un pedido completo:
abre una mesa, agrega platos, envíalos, míralos en `/cocina`, márcalos entregados,
cobra, y ve la venta aparecer en `/ventas`.

**No entenderás las decisiones de este sistema leyendo el código. Úsalo primero.**

### 3. Interioriza las tres reglas que no se rompen

1. **Zona horaria `America/Lima` vía `Intl`.** Prohibido `getDay()` / `getHours()`.
2. **Los registros históricos copian sus datos.** Editar un producto no reescribe el pasado.
3. **La cocina nunca ve precios ni bebidas.** Ni siquiera como campo del JSON.

### 4. Entiende los tres timestamps

`entregado_en` (mesero) ≠ `salida_en` (cocinero) ≠ `completada_en` (derivado).
Ver [sección 12](#12-decisiones-técnicas). Confundirlos rompe el aviso de olvido.

### 5. Recuerda quién usa esto

- Un mesero apurado, de pie, con una mano, bajo el sol
- **Personal de cocina que puede no leer con fluidez** (por eso las fotos)
- Un trabajador en el mercado con una bolsa en la mano
- Un dueño que no programa

**Si un cambio agrega un paso o un texto, probablemente está mal.**

## Mientras desarrollas

**Compilar no es verificar.** El bug más grave de este proyecto fue una tele que mostraba
**1 plato de 4 a 1080p y 0 de 4 a 720p**, con el código compilando perfecto y tres
auditorías de código dándolo por bueno. Solo apareció abriendo la app y midiendo.

**Prueba con datos que tú controles.** Siembra ventas con montos conocidos y compara a
mano contra lo que reporta la pantalla.

**Al terminar:** `npm run revisar` en 0 errores, `npm run build` en exit 0, servidor
detenido, base local limpia (11 mesas, 0 ventas, 0 gastos, 39 productos de carta, 10 de
gasto).

## Antes de desplegar

```
0. Crear en Cloudflare lo que el código nuevo necesite (bucket R2, etc.)
1. npm run base:remota    ← OBLIGATORIO si hay migraciones nuevas
2. npm run desplegar      ← hace build + wrangler pages deploy
3. ESPERAR LA PROPAGACIÓN y verificar
```

**El orden importa y no es negociable.** Si despliegas el código antes de la migración,
las pantallas nuevas buscan columnas que no existen y responden error. Ya se evitó una
vez deteniéndose a tiempo: el bucket R2 no estaba habilitado, la creación falló, y **no se
desplegó el código** — publicarlo habría dejado el sitio apuntando a un bucket inexistente.

**La propagación tarda minutos, no 20 segundos.** Medido el 6 de agosto: el dominio
principal siguió devolviendo 404 durante unos tres minutos después de que el despliegue
dijera "complete". No es un fallo. Espera y reintenta antes de diagnosticar nada.

**No confíes en el mensaje "Deployment complete".** Ya pasó que el despliegue decía
"correcto" y toda la aplicación respondía HTTP 522 por falta de `nodejs_compat`. **Prueba
las rutas, y prueba una ESCRITURA, no solo una lectura.** Subir una foto y borrarla, por
ejemplo: es lo único que demuestra que el binding funciona de verdad contra el servidor.

**Errores pasajeros de la API de Cloudflare existen.** Una migración falló con
`code: 7403 — cuenta no autorizada` y al reintentar entró sin problema, con la misma
cuenta y el mismo comando. Antes de creer que perdiste acceso, diagnostica con una
lectura simple (`wrangler d1 execute ... --remote --command "SELECT 1"`).

**Después limpia los datos de prueba de producción.** Es la base de un restaurante real,
aunque hoy todavía no la use nadie.

## Sobre el dueño

El administrador no programa, pero **escribió una especificación excelente** — con los ciclos de vida
separados, los horarios reales y los riesgos anotados. Toma decisiones rápido y las
sostiene.

**Cuando una decisión suya parezca técnicamente subóptima** (borrar cancelaciones sin
registro, no poner contraseñas), casi siempre ya se le advirtió y decidió igual. Está
documentado en este archivo. **No re-litigues; si crees que hay que revisarlo, dilo una
vez y sigue.**

Escríbele en español simple. Explícale las consecuencias en términos de su restaurante,
no en términos técnicos: *"la tele se llenaría de tarjetas fantasma"* le dice más que
*"la consulta no filtra por `completada_en`"*.
