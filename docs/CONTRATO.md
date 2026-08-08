# CONTRATO TÉCNICO — Sistema de pedidos "Sabores Andinos"

**Etapa 1. Revisión 3 (categorías dinámicas).** Documento normativo. Todo agente implementador obedece
este archivo al pie de la letra. Si algo no está aquí, se pregunta; no se inventa.

Restaurante: Sabores Andinos — Cajabamba, Cajamarca, Perú.
Stack cerrado: **SvelteKit (Svelte 5, runas) + TypeScript + @sveltejs/adapter-cloudflare +
Cloudflare D1 + polling con `fetch`.**
Sin WebSockets. Sin dependencias nuevas fuera de las listadas en el mapa de archivos.

> **Cambios de la revisión 2 respecto de la 1** (por si algún agente ya empezó):
> `comandas.cerrada_en` se llama ahora `completada_en`; el cliente ya no manda `tipo` al
> agregar un item; se agregan `items.anulado`, `sesiones_mesa.jornada_local`, el endpoint
> `liberar`, el endpoint `anular`, `src/hooks.server.ts`, la paginación de la tele y los
> DTO de respuesta de cada endpoint. Ver §10.

> **Revisión 3 — prevalece sobre ejemplos históricos de este documento:** la migración
> `0008_categorias.sql` crea `categorias_producto`, `tipo` pasa a ser un código dinámico
> y cada `items` congela `va_a_cocina`. Toda decisión operativa de cocina, estado de mesa,
> olvido, borradores y cierre de comanda usa `va_a_cocina = 1`, nunca `tipo = 'PLATO'` ni
> un JOIN a categorías. `PLATO` conserva un significado especial únicamente para fotos.
> La carta normal devuelve agotados con `agotado: true`; solo filtra `activo = 0`.

---

## 0. REGLAS INVIOLABLES

Estas reglas anulan cualquier otra cosa, incluida la especificación original del cliente.

1. **NO HAY SONIDO.** Prohibido `new Audio()`, `<audio>` y `AudioContext`.
   botón de "activar sonido" o cualquier alerta sonora. La cocina se guía **solo** por
   color de borde y minutos transcurridos. Se permite únicamente `navigator.vibrate(30)`
   como confirmación táctil opcional de la pulsación larga del **celular del mesero**,
   envuelta en `try/catch`; jamás en cocina.
2. **FUERA DE ALCANCE en etapa 1:** pantalla de administración de la carta con clave, y
   exportación a CSV. **No se construyen ni se esbozan.** Sí se guardan, completos y
   consultables, los datos que una futura exportación necesitará (§1.5).
   > **Nota (etapas posteriores):** esta restricción aplicaba a la etapa 1. En la etapa 2
   > se construyó la exportación —**a Excel, no CSV**, y con la librería cargada solo bajo
   > demanda— dentro de `/ventas` y `/gastos/panel`. La carta editable también se
   > construyó, sin clave por decisión del dueño. Ver [`HANDOFF.md`](HANDOFF.md) y
   > [`../CHANGELOG.md`](../CHANGELOG.md).
3. **ZONA HORARIA:** toda lógica de día/hora usa `America/Lima` (UTC−5 fijo, sin horario de
   verano) vía `Intl.DateTimeFormat`. **Prohibido** `Date.prototype.getDay()`,
   `getHours()`, `getMinutes()`, `getDate()`, `getMonth()`, `getFullYear()` y
   `toLocaleString()` sin `timeZone`. El servidor de Cloudflare corre en UTC: un error aquí
   abre la carta equivocada.
4. **Todo el texto visible está en español**, registro conversacional peruano. Cero inglés
   en la interfaz (ni "loading", ni "OK", ni "error"). Los identificadores de código
   también van en español, salvo palabras reservadas del lenguaje.
5. **Timestamps:** enteros epoch en **milisegundos UTC** (`INTEGER`), nunca texto ISO,
   nunca segundos. Nombre de columna siempre en pasado: `creado_en`, `enviada_en`.
6. **Dinero:** enteros en **céntimos de sol** (`precio_centavos`). Prohibido `REAL`/`float`
   para dinero. `S/ 18.50` se guarda como `1850`.
7. **Nombres de campo:** `snake_case` en SQL, en JSON de la API y en las interfaces
   TypeScript de datos. `camelCase` solo para nombres de funciones y variables locales.
   Esto es obligatorio: evita traducciones entre capas y bugs de mapeo.
8. **El cliente nunca envía precios ni decide el destino de cocina.** El navegador manda
   `carta_id` + `codigo`; el servidor resuelve en D1 `nombre`, `precio_centavos`, `tipo` y
   el `va_a_cocina` de la categoría, y congela los cuatro en el item.
9. **`prefers-reduced-motion: reduce`** desactiva todo parpadeo y transición.
10. **Sin autenticación en etapa 1.** El acceso es por URL no publicada. No se implementa
    login. No se guardan datos personales de clientes.
11. **Booleanos:** en SQLite se guardan como `INTEGER` 0/1; en el JSON de la API viajan
    como `true`/`false`. La conversión se hace en `src/lib/servidor/consultas.ts` y en
    ningún otro lugar.

---

## 1. ESQUEMA DE BASE DE DATOS D1 (SQLite)

Archivo: `migrations/0001_esquema.sql`. Se aplica con
`npx wrangler d1 migrations apply nexo_restaurant --local` (y `--remote` en producción).

### 1.1 Modelo conceptual

- **`mesas`** — las 11 mesas físicas. Catálogo fijo.
- **`sesiones_mesa`** — una **ocupación completa** de la mesa, de LIBRE a LIBRE.
  Es la unidad de rotación y también la **cabecera de la venta** cuando se cobra.
  Hay como máximo **una sesión abierta por mesa** (garantizado por índice único parcial).
- **`comandas`** — un **envío a cocina**. Una comanda = una tarjeta en la tele.
  `enviada_en` es sagrado: nunca se modifica; de ahí salen los minutos y el orden.
- **`items`** — cada renglón pedido. `estado='BORRADOR'` = agregado pero **no enviado**.
  Al enviarse queda `PEDIDO` y se le asigna `comanda_id`. Guarda su propio precio.

Una venta cerrada = fila de `sesiones_mesa` con `cerrada_en` no nulo (cabecera) +
sus `items` (detalle).

**Regla de borrado.** No se borra nada, con **exactamente dos** excepciones, ambas sin
valor histórico:
- un `item` en `BORRADOR` (nunca llegó a cocina ni a la cuenta);
- una `sesion_mesa` **abierta y sin ningún item** (mesa abierta por error, o cuyo único
  borrador se eliminó). Si no se borrara, `abierta_en` quedaría envejeciendo y la
  siguiente ocupación heredaría una rotación inflada.

Nada más se borra jamás. Un plato ya enviado que no se va a preparar se **anula**
(§1.4), no se borra.

### 1.2 SQL completo

```sql
-- =====================================================================
-- Sabores Andinos — esquema D1 (SQLite)
-- Todos los tiempos son enteros: epoch en MILISEGUNDOS UTC.
-- Todo el dinero es entero: CÉNTIMOS de sol (S/ 18.50 -> 1850).
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- MESAS: catálogo fijo del salón. No se crean ni borran desde la app.
-- ---------------------------------------------------------------------
CREATE TABLE mesas (
  numero  INTEGER PRIMARY KEY,               -- 1..11, el número pintado en la mesa
  sillas  INTEGER NOT NULL                   -- capacidad física
);

-- OR IGNORE: la migración es idempotente si se reaplica sobre una base ya sembrada.
-- NOTA: el repositorio siembra 11 mesas de 4 sillas como punto de partida genérico.
-- El número de mesas y sus sillas son configuración de cada local: ajusta estos
-- valores (o edítalos luego en la base) según tu salón real. El despliegue de
-- Sabores Andinos, por ejemplo, usa 4 sillas en las mesas 1–9, 6 en la 10 y 2 en la 11.
INSERT OR IGNORE INTO mesas (numero, sillas) VALUES
  (1,4),(2,4),(3,4),(4,4),(5,4),(6,4),(7,4),(8,4),(9,4),(10,4),(11,4);

-- ---------------------------------------------------------------------
-- SESIONES DE MESA: una ocupación de LIBRE a LIBRE.
-- Se abre cuando el mesero agrega el primer item a una mesa vacía.
-- Se cierra al cobrar. La rotación se mide con cerrada_en - abierta_en.
-- Cuando cerrada_en NO es NULL, esta fila ES la cabecera de una venta.
-- ---------------------------------------------------------------------
CREATE TABLE sesiones_mesa (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  mesa_numero        INTEGER NOT NULL REFERENCES mesas(numero),
  abierta_en         INTEGER NOT NULL,       -- primer item agregado (inicio de rotación)
  primera_comanda_en INTEGER,                -- primer envío a cocina (NULL si aún no envía)
  por_cobrar_en      INTEGER,                -- el mesero tocó "Pidieron la cuenta" (manual)
  cerrada_en         INTEGER,                -- cobro confirmado; NULL = sesión abierta
  comensales         INTEGER,                -- estimado, opcional; NULL si no se anotó
  total_centavos     INTEGER NOT NULL DEFAULT 0,  -- total congelado al cobrar
  fecha_local        TEXT,                   -- 'YYYY-MM-DD' calendario Lima, al cerrar
  hora_local         TEXT,                   -- 'HH:MM' en America/Lima, al cerrar
  jornada_local      TEXT,                   -- día de SERVICIO al que pertenece la venta
                                             -- (ver §3.13: 00:00-05:59 cuenta al día anterior)
  rotacion_ms        INTEGER,                -- cerrada_en - abierta_en, congelado al cerrar
  actualizado_en     INTEGER NOT NULL,
  CHECK (cerrada_en IS NULL OR cerrada_en >= abierta_en),
  -- Una sesión cerrada tiene SIEMPRE su cabecera de venta completa.
  CHECK (
    (cerrada_en IS     NULL AND fecha_local IS     NULL AND hora_local IS     NULL
                            AND jornada_local IS   NULL AND rotacion_ms IS    NULL) OR
    (cerrada_en IS NOT NULL AND fecha_local IS NOT NULL AND hora_local IS NOT NULL
                            AND jornada_local IS NOT NULL AND rotacion_ms IS NOT NULL)
  )
);

-- Regla de oro: como máximo UNA sesión abierta por mesa.
-- El índice único parcial hace imposible el estado inconsistente.
CREATE UNIQUE INDEX ux_sesiones_abierta_por_mesa
  ON sesiones_mesa(mesa_numero) WHERE cerrada_en IS NULL;

-- Consulta caliente del salón: traer las sesiones abiertas.
CREATE INDEX ix_sesiones_abiertas ON sesiones_mesa(mesa_numero) WHERE cerrada_en IS NULL;

-- Consulta de archivo de ventas: por jornada de servicio y por fecha de calendario.
CREATE INDEX ix_sesiones_jornada ON sesiones_mesa(jornada_local);
CREATE INDEX ix_sesiones_fecha   ON sesiones_mesa(fecha_local);

-- ---------------------------------------------------------------------
-- COMANDAS: un envío a cocina. UNA comanda = UNA tarjeta en la tele.
-- enviada_en NUNCA se modifica: editar un plato no reinicia el contador
-- ni reordena la tarjeta. No existe ningún UPDATE de esta columna en todo
-- el repositorio; si aparece uno, es un bug.
-- completada_en se recalcula cada vez que cambia el estado de un item:
--   NULL  = todavía hay platos vivos en PEDIDO -> la tarjeta se ve en la tele
--   valor = todos los platos entregados o anulados -> la tarjeta desaparece sola
-- Una comanda que solo lleva bebidas nace ya completada: la cocina nunca la ve.
-- OJO: se llama completada_en y NO cerrada_en, para no confundirla con
-- sesiones_mesa.cerrada_en, que significa otra cosa (venta cobrada).
-- ---------------------------------------------------------------------
CREATE TABLE comandas (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion_id      INTEGER NOT NULL REFERENCES sesiones_mesa(id),
  mesa_numero    INTEGER NOT NULL,           -- desnormalizado a propósito: la consulta
                                             -- de cocina corre cada 3 s y evita un JOIN
  enviada_en     INTEGER NOT NULL,           -- INMUTABLE
  completada_en  INTEGER,                    -- no quedan items vivos que vayan a cocina
  actualizado_en INTEGER NOT NULL
);

-- Consulta caliente de la tele (cada 3 segundos): comandas vivas, más viejas primero.
CREATE INDEX ix_comandas_vivas  ON comandas(enviada_en) WHERE completada_en IS NULL;
CREATE INDEX ix_comandas_sesion ON comandas(sesion_id);

-- ---------------------------------------------------------------------
-- CATEGORÍAS (migración 0008). Los tres códigos iniciales son protegidos.
-- ---------------------------------------------------------------------
CREATE TABLE categorias_producto (
  codigo          TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  va_a_cocina     INTEGER NOT NULL CHECK (va_a_cocina IN (0,1)),
  orden           INTEGER NOT NULL,
  activo          INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_en       INTEGER NOT NULL,
  actualizado_en  INTEGER NOT NULL
);

-- ---------------------------------------------------------------------
-- ITEMS: cada renglón pedido, cualquiera sea su categoría.
-- BORRADOR = agregado en el celular pero todavía NO enviado a cocina.
-- El precio y el nombre se congelan al crear el item: si mañana cambia
-- la carta, las ventas viejas no se alteran.
-- anulado = se envió a cocina pero no se va a preparar (se acabó el cuy,
-- el cliente se arrepintió). No suma a la cuenta, no retiene la tarjeta.
-- ---------------------------------------------------------------------
CREATE TABLE items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion_id       INTEGER NOT NULL REFERENCES sesiones_mesa(id),
  comanda_id      INTEGER REFERENCES comandas(id),   -- NULL mientras sea BORRADOR
  tipo            TEXT    NOT NULL,
  va_a_cocina     INTEGER NOT NULL DEFAULT 1 CHECK (va_a_cocina IN (0,1)),
  carta_id        TEXT    NOT NULL CHECK (carta_id IN ('TARDE','NOCHE','DOMINGOS')),
  codigo          TEXT    NOT NULL,          -- código del producto en carta.ts
  nombre          TEXT    NOT NULL,          -- nombre congelado al momento de pedir
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),  -- precio unitario congelado
  cantidad        INTEGER NOT NULL CHECK (cantidad > 0 AND cantidad <= 99),
  nota            TEXT    NOT NULL DEFAULT '',  -- "sin ají", "ají aparte", texto libre...
  estado          TEXT    NOT NULL CHECK (estado IN ('BORRADOR','PEDIDO','ENTREGADO')),
  editado         INTEGER NOT NULL DEFAULT 0,   -- 1 = se modificó después de enviarse
  anulado         INTEGER NOT NULL DEFAULT 0,   -- 1 = no se va a preparar ni se cobra
  creado_en       INTEGER NOT NULL,
  enviado_en      INTEGER,                   -- momento del envío a cocina
  entregado_en    INTEGER,                   -- momento en que el mesero lo marcó entregado
  editado_en      INTEGER,                   -- última edición posterior al envío
  anulado_en      INTEGER,                   -- momento de la anulación
  actualizado_en  INTEGER NOT NULL,

  -- Un item es BORRADOR o pertenece a una comanda. Nunca ambas, nunca ninguna.
  CHECK (
    (estado =  'BORRADOR' AND comanda_id IS     NULL AND enviado_en IS     NULL) OR
    (estado <> 'BORRADOR' AND comanda_id IS NOT NULL AND enviado_en IS NOT NULL)
  ),
  -- entregado_en existe si y solo si el item está ENTREGADO.
  CHECK (
    (estado =  'ENTREGADO' AND entregado_en IS NOT NULL) OR
    (estado <> 'ENTREGADO' AND entregado_en IS     NULL)
  ),
  -- Solo se anula lo que ya se envió y todavía no se entregó.
  CHECK (
    (anulado = 0 AND anulado_en IS     NULL) OR
    (anulado = 1 AND anulado_en IS NOT NULL AND estado = 'PEDIDO')
  ),
  -- editado_en existe si y solo si editado = 1.
  CHECK ((editado = 0 AND editado_en IS NULL) OR (editado = 1 AND editado_en IS NOT NULL))
);

-- Tarjeta de cocina: traer los platos de las comandas vivas.
CREATE INDEX ix_items_comanda ON items(comanda_id);

-- Vista de mesa y cálculo de estado/total de la sesión.
CREATE INDEX ix_items_sesion  ON items(sesion_id, estado);

-- Índice parcial para "¿esta comanda todavía tiene platos vivos pendientes?"
-- y para el aviso de olvido a los 15 minutos.
CREATE INDEX ix_items_platos_pendientes
  ON items(comanda_id, enviado_en)
  WHERE estado = 'PEDIDO' AND va_a_cocina = 1 AND anulado = 0;
```

**Sin `ON DELETE CASCADE` en ninguna clave foránea.** Un `CASCADE` sobre datos de venta es
una escopeta cargada apuntando al archivo histórico; y como las sesiones con items nunca se
borran, no hace falta.

**Sin columna `mesas.activa`.** La revisión anterior la tenía y a la vez el contrato de API
exigía devolver siempre las 11 mesas: dos reglas que se contradecían. Las 11 mesas son
fijas y siempre se devuelven.

### 1.3 Consultas calientes (usar exactamente estas)

**Cocina — corre cada 3 segundos. Solo `va_a_cocina = 1`, nunca devuelve precios.**
`?1` = `ahora_ms` del servidor.

```sql
SELECT c.id           AS comanda_id,
       c.mesa_numero  AS mesa_numero,
       c.enviada_en   AS enviada_en,
       i.id           AS item_id,
       i.nombre       AS nombre,
       i.cantidad     AS cantidad,
       i.nota         AS nota,
       i.estado       AS estado,
       i.editado      AS editado,
       i.anulado      AS anulado
FROM comandas c
JOIN items i ON i.comanda_id = c.id AND i.va_a_cocina = 1
WHERE
  -- la tarjeta vive mientras le quede al menos un plato vivo sin entregar...
  EXISTS (SELECT 1 FROM items v
          WHERE v.comanda_id = c.id AND v.va_a_cocina = 1
            AND v.estado = 'PEDIDO' AND v.anulado = 0)
  -- ...o mientras una anulación reciente todavía tenga que verse en la tele.
  OR EXISTS (SELECT 1 FROM items a
             WHERE a.comanda_id = c.id AND a.va_a_cocina = 1
               AND a.anulado = 1 AND a.anulado_en > ?1 - 120000)
ORDER BY c.enviada_en ASC, i.id ASC;
```

La condición se escribe con `EXISTS` y **no** con `completada_en IS NULL` a propósito:
`completada_en` es una caché para índices y para el resto de la app, pero la pantalla que
no puede equivocarse nunca es la de la cocina. Si algún día un camino de escritura olvida
recalcular la caché, la tele sigue mostrando la verdad. Ninguna columna de precio aparece
en el `SELECT`; el JOIN usa la decisión congelada `i.va_a_cocina = 1`.

**Recálculo de `completada_en`** (obligatorio después de CADA cambio de estado de item,
anulación o creación de comanda; se ejecuta dentro del mismo `db.batch()`):

```sql
UPDATE comandas
SET completada_en = CASE
      WHEN EXISTS (SELECT 1 FROM items
                   WHERE comanda_id = comandas.id
                     AND va_a_cocina = 1 AND estado = 'PEDIDO' AND anulado = 0)
      THEN NULL ELSE ?1 END,
    actualizado_en = ?1
WHERE id = ?2;
```

**Cierre forzado de las comandas de una sesión** (solo al cobrar, §3.10):

```sql
UPDATE comandas
SET completada_en = ?1, actualizado_en = ?1
WHERE sesion_id = ?2 AND completada_en IS NULL;
```

**Estado del salón** (una sola consulta, 11 filas exactas):

```sql
SELECT m.numero, m.sillas, s.id AS sesion_id, s.abierta_en, s.por_cobrar_en,
       -- Total cobrable: enviado, no anulado.
       COALESCE(SUM(CASE WHEN i.estado <> 'BORRADOR' AND i.anulado = 0
                         THEN i.cantidad * i.precio_centavos END),0) AS total_centavos,
       -- Total mostrado en la tarjeta de mesa: incluye lo que aún no se manda.
       COALESCE(SUM(CASE WHEN i.anulado = 0
                         THEN i.cantidad * i.precio_centavos END),0) AS total_con_borradores_centavos,
       COALESCE(SUM(CASE WHEN i.estado = 'BORRADOR' THEN 1 ELSE 0 END),0) AS borradores,
       COALESCE(SUM(CASE WHEN i.estado = 'PEDIDO' AND i.va_a_cocina = 1 AND i.anulado = 0
                         THEN 1 ELSE 0 END),0) AS platos_pendientes,
       COALESCE(SUM(CASE WHEN i.estado <> 'BORRADOR' AND i.anulado = 0
                         THEN 1 ELSE 0 END),0) AS items_enviados,
       MIN(CASE WHEN i.estado = 'PEDIDO' AND i.va_a_cocina = 1 AND i.anulado = 0
                THEN i.enviado_en END) AS pendiente_mas_viejo_en
FROM mesas m
LEFT JOIN sesiones_mesa s ON s.mesa_numero = m.numero AND s.cerrada_en IS NULL
LEFT JOIN items i ON i.sesion_id = s.id
GROUP BY m.numero
ORDER BY m.numero;
```

`platos_pendientes` e `items_enviados` cuentan **renglones**, no unidades: se usan solo
para derivar el estado de la mesa (§7.1), nunca se muestran como número al usuario.
`s.id`, `s.abierta_en` y `s.por_cobrar_en` son columnas sin agregar dentro de un `GROUP BY`:
es correcto y determinista porque el índice único parcial garantiza como máximo una sesión
abierta por mesa.

### 1.4 Anulación de un plato (caso "se acabó el cuy")

**Por qué existe.** El ciclo del plato que fijó el cliente es `PEDIDO → ENTREGADO`, y esta
revisión **no lo cambia**: `anulado` es una **marca**, igual que `editado`, no un estado
nuevo. Sin ella, un plato que la cocina no puede preparar se queda `PEDIDO` para siempre:
retiene la tarjeta en la tele, mantiene la mesa en `EN_COCINA` y —lo grave— se le cobra al
cliente un plato que nunca comió. Editar la cantidad no sirve: el `CHECK` obliga a
`cantidad > 0`, y bajar a cero no es representable ni debería serlo.

Reglas:
- Solo se anula un item `PEDIDO` y no anulado. Un `BORRADOR` se borra; un `ENTREGADO` ya se
  sirvió y se cobra.
- Un item anulado: no suma al total, no retiene la comanda, no dispara aviso de olvido, no
  se puede editar ni marcar entregado.
- La anulación **se puede deshacer** (`{"anulado": false}`) mientras la sesión siga abierta.
- En la tele el renglón anulado se ve **tachado y con la palabra `ANULADO`** durante
  `GRACIA_ANULADO_MS` (2 minutos) aunque la tarjeta ya no tenga otros platos vivos. El
  cocinero tiene que enterarse de que deje de prepararlo; si la tarjeta se esfumara en
  silencio, seguiría cocinando.
- El item anulado **nunca se borra**: queda en el detalle de la venta con `anulado = 1`,
  que es exactamente el dato que interesa mirar después ("¿cuántos platos se cayeron?").

### 1.5 Datos de la venta archivada (requisito §8 de la especificación)

Aunque la exportación a CSV está fuera de alcance, **todo lo que esa exportación necesitará
tiene que quedar guardado desde el día uno**. Comprobación campo por campo:

| Dato pedido por la spec | Dónde vive |
|---|---|
| Fecha y hora | `sesiones_mesa.fecha_local`, `hora_local`, `cerrada_en` |
| Jornada de servicio (noche que cruza medianoche) | `sesiones_mesa.jornada_local` |
| Mesa | `sesiones_mesa.mesa_numero` |
| Comensales estimados | `sesiones_mesa.comensales` |
| Plato: nombre, cantidad, precio unitario | `items.nombre`, `cantidad`, `precio_centavos` |
| Turno del plato | `items.carta_id` |
| Tiempo de cocina por plato | `items.entregado_en - items.enviado_en` |
| Tiempo de rotación de la mesa | `sesiones_mesa.rotacion_ms` |
| Total de la venta | `sesiones_mesa.total_centavos` |

Consulta de referencia del archivo (no se expone como endpoint en etapa 1; se corre con
`wrangler d1 execute` cuando el administrador quiera mirar los días de prueba):

```sql
SELECT s.jornada_local, s.fecha_local, s.hora_local, s.mesa_numero, s.comensales,
       s.total_centavos, s.rotacion_ms,
       i.carta_id, i.tipo, i.nombre, i.cantidad, i.precio_centavos,
       i.cantidad * i.precio_centavos AS subtotal_centavos,
       i.anulado,
       CASE WHEN i.entregado_en IS NOT NULL AND i.enviado_en IS NOT NULL
            THEN i.entregado_en - i.enviado_en END AS tiempo_cocina_ms
FROM sesiones_mesa s
JOIN items i ON i.sesion_id = s.id AND i.estado <> 'BORRADOR'
WHERE s.cerrada_en IS NOT NULL
ORDER BY s.cerrada_en ASC, i.id ASC;
```

`tiempo_cocina_ms` queda `NULL` cuando el plato se cobró sin que nadie lo marcara entregado.
Eso es un dato, no un hueco: **está prohibido inventar un `entregado_en` al cobrar.** Un
tiempo de cocina falso es peor que ninguno.

### 1.6 Reglas de escritura y concurrencia

- D1 no tiene transacciones interactivas. **Toda operación multi-sentencia usa
  `platform.env.DB.batch([...])`**, que es atómica. Prohibido encadenar `await` sueltos
  para una misma operación lógica.
- Dos meseros pueden abrir la misma mesa. La política es **último en escribir gana**, sin
  bloqueos. El índice único parcial impide la única inconsistencia grave (dos sesiones
  abiertas en la misma mesa); si el `INSERT` de sesión choca, el servidor reintenta una vez
  leyendo la sesión abierta existente y usándola.
- `actualizado_en` se escribe en **cada** `UPDATE`, siempre con el mismo `ahora_ms`
  calculado una sola vez por petición (`const ahora = Date.now()` en la primera línea del
  handler). `Date.now()` está permitido: da epoch UTC, no toca calendario local.
- `DELETE` solo en los dos casos de §1.1.

---

## 2. TIPOS TypeScript COMPARTIDOS

Contenido exacto de **`src/lib/tipos.ts`**. Es la única fuente de verdad de las formas de
datos; servidor y navegador importan de aquí. **Cada endpoint tiene su tipo de respuesta
declarado**: ningún agente debe inventar la forma de un `datos`.

```ts
// =====================================================================
// src/lib/tipos.ts — Tipos compartidos de Sabores Andinos.
// Regla: los campos de datos van en snake_case (igual que en la base y
// en el JSON de la API). Nada de traducir nombres entre capas.
// Todos los tiempos son epoch en MILISEGUNDOS UTC.
// Todo el dinero es entero en CÉNTIMOS de sol.
// =====================================================================

/** Las tres cartas del restaurante. */
export type CartaId = 'TARDE' | 'NOCHE' | 'DOMINGOS';

/** Código estable de una categoría: PLATO, BEBIDA, PORCION o uno administrado. */
export type TipoItem = string;

/**
 * Ciclo del item — dos estados vivos, tal como lo fijó el cliente:
 *  BORRADOR  -> agregado en el celular, todavía no enviado a cocina
 *  PEDIDO    -> enviado a cocina, todavía no entregado
 *  ENTREGADO -> el mesero lo dejó en la mesa
 * "editado" y "anulado" son MARCAS, no estados.
 */
export type EstadoItem = 'BORRADOR' | 'PEDIDO' | 'ENTREGADO';

/**
 * Ciclo de la mesa. POR_COBRAR y LIBRE son manuales;
 * EN_COCINA y COMIENDO se deducen de los items.
 */
export type EstadoMesa = 'LIBRE' | 'EN_COCINA' | 'COMIENDO' | 'POR_COBRAR';

/** Antigüedad de una comanda: verde 0–9 min, ámbar 10–19 min, rojo 20+ min. */
export type EdadComanda = 'VERDE' | 'AMBAR' | 'ROJO';

/** Día de la semana en America/Lima, en minúsculas y sin tildes. */
export type DiaLima =
  | 'domingo' | 'lunes' | 'martes' | 'miercoles'
  | 'jueves' | 'viernes' | 'sabado';

// ---------------------------------------------------------------------
// CARTA
// ---------------------------------------------------------------------

/**
 * Lo que el cliente escribe a mano en src/lib/carta.ts.
 * Solo "nombre" y "precio" son obligatorios.
 */
export interface ProductoConfig {
  /** Nombre tal cual sale en la carta. Ej: 'Cuy frito con papa' */
  nombre: string;
  /** Precio en SOLES, con decimales. Ej: 18.5  ó  22 */
  precio: number;
  /** Configuración histórica. En D1, false = desactivado indefinidamente. */
  activo?: boolean;
  /** Opcional. Si no se pone, se calcula solo desde el nombre. No cambiarlo nunca. */
  codigo?: string;
}

/** Una de las tres listas, tal como el cliente la escribe. */
export interface ListaConfig {
  /** Nombre visible de la carta. Ej: 'Turno Tarde' */
  nombre: string;
  platos: ProductoConfig[];
  bebidas: ProductoConfig[];
}

/** El archivo carta.ts completo, tal como el cliente lo escribe. */
export type ConfigCarta = Record<CartaId, ListaConfig>;

/** Producto ya normalizado: con código resuelto y precio en céntimos. */
export interface Producto {
  codigo: string;
  nombre: string;
  precio_centavos: number;
  activo: boolean;
  tipo: TipoItem;
  carta_id: CartaId;
  foto_actualizada_en: number | null;
  agotado_desde: number | null;
  agotado_hasta: number | null;
  agotado: boolean;
}

export interface CategoriaProducto {
  codigo: TipoItem;
  nombre: string;
  va_a_cocina: boolean;
  orden: number;
  activo: boolean;
  protegida: boolean;
}

export interface GrupoCarta {
  codigo: TipoItem;
  nombre: string;
  va_a_cocina: boolean;
  orden: number;
  productos: Producto[];
}

/** Lista normalizada y ordenada alfabéticamente. */
export interface Carta {
  id: CartaId;
  nombre: string;
  categorias: GrupoCarta[];
}

// ---------------------------------------------------------------------
// TIEMPO Y TURNO
// ---------------------------------------------------------------------

/** Descomposición de un instante en las partes locales de Lima. */
export interface PartesLima {
  dia: DiaLima;
  /** Fecha de CALENDARIO en Lima, 'YYYY-MM-DD'. */
  fecha_local: string;
  /** Hora local de Lima 'HH:MM' (24 h, siempre dos dígitos). */
  hora_local: string;
  /**
   * Día de SERVICIO: entre las 00:00 y las 05:59 devuelve la fecha del día
   * anterior, porque esa madrugada pertenece al turno noche que empezó ayer.
   * Solo se usa para agrupar ventas y para la vigencia del cambio manual de
   * carta. NUNCA para elegir la carta (ahí manda el día de calendario).
   */
  jornada_local: string;
  /** Minutos transcurridos del día local: 0..1439. */
  minutos_del_dia: number;
}

/** Resultado de decidir qué carta abrir. */
export interface SugerenciaCarta {
  /** Carta sugerida por día y hora. null solo los sábados. */
  carta_id: CartaId | null;
  /** true los sábados: se muestra 'Hoy no hay servicio' y se elige a mano. */
  sin_servicio: boolean;
  dia: DiaLima;
  hora_local: string;
  fecha_local: string;
  jornada_local: string;
  /** Frase lista para mostrar. Ej: 'Domingos Criollos (domingo, 12:40)' */
  motivo: string;
}

/** Lo que se guarda en localStorage cuando el mesero cambia la carta a mano. */
export interface CartaManual {
  carta_id: CartaId;
  /** Jornada de servicio en la que se fijó. Fuera de ella, el override se descarta. */
  jornada_local: string;
  fijado_en: number;
}

// ---------------------------------------------------------------------
// ITEMS, COMANDAS Y MESAS (formas que viajan por la API)
// ---------------------------------------------------------------------

export interface ItemDTO {
  id: number;
  comanda_id: number | null;
  tipo: TipoItem;
  va_a_cocina: boolean;
  carta_id: CartaId;
  codigo: string;
  nombre: string;
  cantidad: number;
  nota: string;
  precio_centavos: number;
  /** cantidad * precio_centavos. Es 0 si el item está anulado. */
  subtotal_centavos: number;
  estado: EstadoItem;
  editado: boolean;
  anulado: boolean;
  creado_en: number;
  enviado_en: number | null;
  entregado_en: number | null;
  editado_en: number | null;
  anulado_en: number | null;
  /** entregado_en - enviado_en, o null si todavía no se entregó. */
  tiempo_cocina_ms: number | null;
  /** true si va_a_cocina y sigue PEDIDO más de 15 min sin entregar. */
  alerta_olvido: boolean;
}

/** Una comanda vista por el mesero (incluye bebidas y anulados). */
export interface ComandaDTO {
  id: number;
  mesa_numero: number;
  enviada_en: number;
  completada_en: number | null;
  /** Minutos enteros transcurridos desde enviada_en, según el reloj del servidor. */
  minutos: number;
  edad: EdadComanda;
  items: ItemDTO[];
}

/** Un plato visto por la cocina. SIN precios. Jamás incluye bebidas. */
export interface ItemCocinaDTO {
  id: number;
  codigo: string;
  /** Versión de la foto; null si el producto ya no existe o nunca se modificó. */
  foto_actualizada_en: number | null;
  nombre: string;
  cantidad: number;
  nota: string;
  editado: boolean;
  entregado: boolean;
  anulado: boolean;
}

/** Una tarjeta de la tele. SIN precios ni totales. */
export interface ComandaCocinaDTO {
  id: number;
  mesa_numero: number;
  enviada_en: number;
  /** Hora local de Lima 'HH:MM' en que entró el pedido. */
  hora_local: string;
  minutos: number;
  edad: EdadComanda;
  items: ItemCocinaDTO[];
}

/** Una mesa en la cuadrícula del salón. */
export interface MesaResumenDTO {
  numero: number;
  sillas: number;
  estado: EstadoMesa;
  /** Null solo si NO hay sesión abierta. Puede ser un número con estado 'LIBRE'
   *  cuando la mesa tiene únicamente borradores (ver §7.1, regla 5). */
  sesion_id: number | null;
  /** Hay items agregados sin enviar. Se dibuja con borde punteado. */
  tiene_borrador: boolean;
  /** Total de lo ya enviado y no anulado (platos + bebidas). */
  total_centavos: number;
  /** Total incluyendo borradores. Es el que se muestra en la tarjeta de mesa. */
  total_con_borradores_centavos: number;
  abierta_en: number | null;
  /** Minutos que lleva ocupada la mesa. 0 si no hay sesión abierta. */
  minutos_ocupada: number;
  /** Renglones de plato vivos sin entregar. Uso interno de la interfaz. */
  platos_pendientes: number;
  /** Algún plato pasó los 15 minutos sin entregarse: la mesa parpadea. */
  alerta_olvido: boolean;
}

/** La pantalla de una mesa abierta. */
export interface MesaDetalleDTO extends MesaResumenDTO {
  comensales: number | null;
  por_cobrar_en: number | null;
  /** Comandas ya enviadas, de la más antigua a la más nueva. */
  comandas: ComandaDTO[];
  /** Items agregados y todavía no enviados. */
  borradores: ItemDTO[];
}

/** Resumen devuelto al cobrar y cerrar la mesa. */
export interface VentaDTO {
  sesion_id: number;
  mesa_numero: number;
  fecha_local: string;    // 'YYYY-MM-DD'
  hora_local: string;     // 'HH:MM'
  jornada_local: string;  // 'YYYY-MM-DD'
  comensales: number | null;
  total_centavos: number;
  rotacion_ms: number;
  abierta_en: number;
  cerrada_en: number;
  items: ItemDTO[];
}

// ---------------------------------------------------------------------
// SOBRE DE RESPUESTA DE LA API
// ---------------------------------------------------------------------

export type CodigoError =
  | 'CUERPO_INVALIDO'      // 400 — falta un campo o tiene tipo equivocado
  | 'CANTIDAD_INVALIDA'    // 400 — cantidad fuera de 1..99
  | 'CARTA_INVALIDA'       // 400 — carta_id no es TARDE | NOCHE | DOMINGOS
  | 'MESA_NO_EXISTE'       // 404 — número de mesa fuera de 1..11
  | 'ITEM_NO_EXISTE'       // 404
  | 'SESION_NO_ABIERTA'    // 409 — la mesa está libre
  | 'ITEM_YA_ENVIADO'      // 409 — se intentó borrar un item que ya fue a cocina
  | 'ITEM_NO_ENVIADO'      // 409 — se intentó entregar o anular un BORRADOR
  | 'ITEM_ANULADO'         // 409 — se intentó editar o entregar un item anulado
  | 'ITEM_YA_ENTREGADO'    // 409 — se intentó anular algo ya servido
  | 'SIN_BORRADORES'       // 409 — se tocó "Enviar" sin nada que enviar
  | 'HAY_BORRADORES'       // 409 — se intentó cobrar con items sin enviar
  | 'MESA_CON_CONSUMO'     // 409 — se intentó liberar una mesa que ya consumió
  | 'PRODUCTO_NO_EN_CARTA' // 409 — el código no existe o está desactivado
  | 'ERROR_INTERNO';       // 500

export interface ErrorAPI {
  codigo: CodigoError;
  /** Mensaje ya redactado en español peruano, listo para mostrar al mesero. */
  mensaje: string;
}

export interface RespuestaOk<T> {
  ok: true;
  /** Reloj del SERVIDOR. El navegador calcula minutos contra este valor. */
  ahora_ms: number;
  datos: T;
}

export interface RespuestaError {
  ok: false;
  ahora_ms: number;
  error: ErrorAPI;
}

export type Respuesta<T> = RespuestaOk<T> | RespuestaError;

// ---------------------------------------------------------------------
// CUERPOS DE PETICIÓN
// ---------------------------------------------------------------------

/** OJO: no lleva "tipo" ni "precio". El servidor los resuelve desde la carta. */
export interface CuerpoAgregarItem {
  carta_id: CartaId;
  codigo: string;
  cantidad: number;   // 1..99
  nota?: string;      // '' si no hay
}

export interface CuerpoEditarItem {
  cantidad?: number;  // 1..99
  nota?: string;
}

export interface CuerpoEnviar {
  comensales?: number | null;
}

export interface CuerpoEntregado {
  entregado: boolean;
}

export interface CuerpoAnular {
  anulado: boolean;
}

export interface CuerpoComensales {
  comensales: number | null;
}

export interface CuerpoCobrar {
  comensales?: number | null;
  /** true = descartar los borradores pendientes y cobrar igual. */
  descartar_borradores?: boolean;
}

// ---------------------------------------------------------------------
// RESPUESTAS POR ENDPOINT (el campo "datos" de RespuestaOk)
// ---------------------------------------------------------------------

export interface DatosEstado {
  /** Siempre las 11 mesas, ordenadas por numero. */
  mesas: MesaResumenDTO[];
  sugerencia_carta: SugerenciaCarta;
}

export interface DatosMesa {
  mesa: MesaDetalleDTO;
}

export interface DatosItem {
  item: ItemDTO;
  mesa: MesaResumenDTO;
}

export interface DatosMesaSola {
  mesa: MesaResumenDTO;
}

export interface DatosEnviar {
  comanda: ComandaDTO;
  mesa: MesaResumenDTO;
}

export interface DatosCobrar {
  venta: VentaDTO;
  mesa: MesaResumenDTO;
}

export interface DatosCocina {
  comandas: ComandaCocinaDTO[];
  /** Hora del servidor en Lima 'HH:MM'. La tele la muestra grande: si se
   *  congela, el personal ve al toque que la pantalla se quedó pegada. */
  hora_local: string;
}

export interface DatosCarta {
  sugerencia: SugerenciaCarta;
  categorias: CategoriaProducto[];
  /** Diccionario, no arreglo: se accede por CartaId, sin depender del orden. */
  cartas: Record<CartaId, Carta>;
}
```

### 2.1 Constantes obligatorias (`src/lib/constantes.ts`)

```ts
export const ZONA_HORARIA = 'America/Lima' as const;
export const MINUTOS_AMBAR = 10;
export const MINUTOS_ROJO = 20;
export const MINUTOS_OLVIDO = 15;
export const REFRESCO_COCINA_MS = 3_000;
export const REFRESCO_SALON_MS = 5_000;
export const REFRESCO_MESA_MS = 5_000;
export const INTERPOLACION_MINUTOS_MS = 15_000; // repintado de minutos entre sondeos
export const CANTIDAD_MAXIMA = 99;
export const GRACIA_ANULADO_MS = 120_000;      // el anulado se ve 2 min en la tele
export const TARJETAS_POR_PAGINA_COCINA = 9;   // 3 columnas x 3 filas
export const ROTACION_PAGINA_COCINA_MS = 12_000;
/** Horas locales que, siendo de madrugada, pertenecen a la jornada anterior. */
export const CORTE_JORNADA_HORAS = 6;
export const NOTAS_FRECUENTES = [
  'sin ají', 'ají aparte', 'sin cebolla', 'para llevar', 'término medio'
] as const;
```

---

## 3. CONTRATO DE API

Base: `/api`. Todas las respuestas son JSON con el sobre `Respuesta<T>` de §2.
Todas incluyen `ahora_ms` (reloj del servidor) — **el navegador nunca usa su propio reloj
para calcular minutos**, porque la smart TV puede tener la hora mal.

Cabeceras obligatorias en toda respuesta:
`Content-Type: application/json; charset=utf-8` y `Cache-Control: no-store`.

Todos los `POST`/`PATCH`/`DELETE` responden `200`; solo la creación de item responde `201`.
En error se usa el código HTTP indicado junto a cada `CodigoError` en §2.

**Ninguna operación de la API depende de la carta sugerida ni del día.** Entregar, editar,
anular, cobrar y liberar funcionan siempre, incluido el sábado y de madrugada. Solo
*agregar* un item exige un `carta_id` válido, que el mesero puede elegir a mano.

### 3.1 `GET /api/estado` — cuadrícula del salón
Poll cada 5 s desde la pantalla del salón. `datos`: `DatosEstado`.

```json
{
  "mesas": [
    {
      "numero": 1, "sillas": 4, "estado": "EN_COCINA", "sesion_id": 42,
      "tiene_borrador": false, "total_centavos": 5400,
      "total_con_borradores_centavos": 5400, "abierta_en": 1786500000000,
      "minutos_ocupada": 23, "platos_pendientes": 2, "alerta_olvido": true
    }
  ],
  "sugerencia_carta": {
    "carta_id": "TARDE", "sin_servicio": false, "dia": "martes",
    "hora_local": "13:05", "fecha_local": "2026-08-04",
    "jornada_local": "2026-08-04",
    "motivo": "Turno Tarde (martes, 13:05)"
  }
}
```
El arreglo `mesas` trae **siempre las 11 mesas**, ordenadas por `numero`, existan o no
sesiones abiertas.

### 3.2 `GET /api/mesa/[numero]` — pantalla de la mesa
`numero` es 1..11. Poll cada 5 s mientras la pantalla esté visible. `datos`: `DatosMesa`.

```json
{
  "mesa": {
    "numero": 3, "sillas": 4, "estado": "COMIENDO", "sesion_id": 42,
    "tiene_borrador": true, "total_centavos": 5400,
    "total_con_borradores_centavos": 6200, "abierta_en": 1786500000000,
    "minutos_ocupada": 23, "platos_pendientes": 0, "alerta_olvido": false,
    "comensales": 4, "por_cobrar_en": null,
    "comandas": [
      {
        "id": 88, "mesa_numero": 3, "enviada_en": 1786500060000,
        "completada_en": 1786501200000, "minutos": 19, "edad": "AMBAR",
        "items": [
          {
            "id": 501, "comanda_id": 88, "tipo": "PLATO", "carta_id": "TARDE",
            "codigo": "tarde-lomo-saltado", "nombre": "Lomo saltado",
            "cantidad": 1, "nota": "sin ají", "precio_centavos": 2400,
            "subtotal_centavos": 2400, "estado": "ENTREGADO", "editado": true,
            "anulado": false, "creado_en": 1786500050000,
            "enviado_en": 1786500060000, "entregado_en": 1786501200000,
            "editado_en": 1786500300000, "anulado_en": null,
            "tiempo_cocina_ms": 1140000, "alerta_olvido": false
          }
        ]
      }
    ],
    "borradores": []
  }
}
```
Si **no hay sesión abierta**: `estado: "LIBRE"`, `sesion_id: null`, `comandas: []`,
`borradores: []`, `abierta_en: null`, totales en `0`.
Si hay sesión abierta pero solo con borradores, el estado también es `"LIBRE"` pero
`sesion_id` trae número y `tiene_borrador` es `true` (§7.1, regla 5).

### 3.3 `POST /api/mesa/[numero]/items` — agregar plato o bebida (queda en BORRADOR)
Si la mesa no tiene sesión abierta, **este endpoint la abre** (`abierta_en = ahora`).

Cuerpo (`CuerpoAgregarItem`):
```json
{ "carta_id": "TARDE", "codigo": "tarde-lomo-saltado", "cantidad": 2, "nota": "ají aparte" }
```
- El servidor busca `codigo` en la carta `carta_id`; si no existe o tiene `activo:false`,
  responde `409 PRODUCTO_NO_EN_CARTA` con
  `"Ese plato ya no está en la carta de hoy."`
- Copia `nombre`, `precio_centavos` **y `tipo`** desde la carta. El cuerpo **no lleva
  `tipo`**; si viene, se ignora.
- Si ya existe un `BORRADOR` idéntico (mismo `codigo` y misma `nota`), **suma la cantidad**
  en lugar de crear otra fila. La suma se **topa en `CANTIDAD_MAXIMA` (99)**; si el
  resultado excediera 99, se deja en 99 y se responde igual `201` (nunca se revienta el
  `CHECK` de la tabla con un 500).
- `nota` se recorta a 120 caracteres y se normalizan los espacios.

Respuesta `201`, `datos`: `DatosItem`.

### 3.4 `PATCH /api/items/[id]` — editar cantidad o nota
Cuerpo (`CuerpoEditarItem`): `{ "cantidad": 3 }`, `{ "nota": "sin cebolla" }` o ambos.

Reglas:
- Si el item está en `BORRADOR`: se modifica y **no** se marca como editado.
- Si está en `PEDIDO` o `ENTREGADO`: se modifica, `editado = 1`, `editado_en = ahora`.
  **No se toca `comandas.enviada_en`**, no se reordena la tarjeta, no se reabre una comanda
  ya completada, no se recalcula la antigüedad. Si el cliente quiere más comida, se agrega
  un item nuevo y se envía otra comanda.
- Si el item está anulado: `409 ITEM_ANULADO`,
  `"Ese plato está anulado. Quítale la anulación primero."`
- La sesión tiene que estar abierta; si ya se cobró, `409 SESION_NO_ABIERTA`.

Respuesta `datos`: `DatosItem`.

> **Garantía estructural.** `enviada_en` vive en `comandas` y nunca en `items`; ningún
> camino de escritura de esta API la actualiza. Que editar un plato no reinicie el
> contador ni reordene la tarjeta no depende de la disciplina del programador: no hay
> forma de expresarlo en el esquema.

### 3.5 `DELETE /api/items/[id]` — quitar un item
Permitido **solo** si `estado = 'BORRADOR'`. Si ya fue enviado responde
`409 ITEM_YA_ENVIADO` con `"Ese plato ya se fue a cocina. Anúlalo o edítalo, no lo borres."`

Si con este borrado la sesión se queda **sin ningún item**, la sesión también se borra
(§1.1) y la mesa vuelve a estar libre de verdad, con su rotación sin arrancar.

Respuesta `datos`: `DatosMesaSola`.

### 3.6 `POST /api/mesa/[numero]/enviar` — enviar a cocina
Convierte **todos** los borradores de la sesión en una sola comanda nueva.

Cuerpo (`CuerpoEnviar`): `{ "comensales": 4 }` (opcional; si viene, actualiza la sesión).

Efectos, en un solo `batch()`:
1. `INSERT` en `comandas` con `enviada_en = ahora`, `completada_en = NULL`.
2. `UPDATE items` de la sesión con `estado='BORRADOR'`: `estado='PEDIDO'`,
   `comanda_id`, `enviado_en = ahora`.
3. Recalcular `comandas.completada_en` (§1.3): si la comanda solo lleva bebidas, nace
   completada y la tele nunca la muestra.
4. Si `sesiones_mesa.primera_comanda_en` es NULL, se fija en `ahora`.
5. **Si la comanda lleva al menos un item con `va_a_cocina = 1`, `por_cobrar_en` vuelve a `NULL`.**
   Es el caso del pedido tardío después de pedir la cuenta: la mesa dejó de estar por
   cobrar porque acaba de pedir más comida.

Sin borradores: `409 SIN_BORRADORES`, `"No hay nada nuevo que mandar a la cocina."`

Respuesta `datos`: `DatosEnviar`.

### 3.7 `POST /api/items/[id]/entregado` — marcar o desmarcar entregado
Cuerpo (`CuerpoEntregado`): `{ "entregado": true }` (`false` deshace un toque equivocado).

- `true`: `estado='ENTREGADO'`, `entregado_en = ahora`.
- `false`: `estado='PEDIDO'`, `entregado_en = NULL`.
- En ambos casos se recalcula `comandas.completada_en` (§1.3) en el mismo `batch()`.
  Desmarcar **reabre** la comanda: la tarjeta vuelve a la tele con su `enviada_en`
  original, en su posición original y con los minutos que le corresponden — que serán
  muchos. Eso es correcto y deseado.
- Si el item está en `BORRADOR`: `409 ITEM_NO_ENVIADO`,
  `"Ese plato todavía no se manda a cocina."`
- Si el item está anulado: `409 ITEM_ANULADO`, `"Ese plato está anulado."`

Respuesta `datos`: `DatosItem`.

### 3.8 `POST /api/items/[id]/anular` — anular o restituir un plato ya enviado
Cuerpo (`CuerpoAnular`): `{ "anulado": true }` o `{ "anulado": false }`.

- `true`: solo si `estado='PEDIDO'`. Marca `anulado=1`, `anulado_en = ahora`.
  Si está en `BORRADOR` → `409 ITEM_NO_ENVIADO` (`"Ese plato todavía no se manda a
  cocina; bórralo nomás."`). Si está `ENTREGADO` → `409 ITEM_YA_ENTREGADO`
  (`"Ese plato ya se sirvió."`).
- `false`: quita la marca (`anulado=0`, `anulado_en=NULL`).
- Siempre se recalcula `comandas.completada_en` en el mismo `batch()`.
- El total de la mesa baja de inmediato.

Respuesta `datos`: `DatosItem`.

### 3.9 `POST /api/mesa/[numero]/por-cobrar` — pidieron la cuenta (manual)
Cuerpo: `{}`. Fija `por_cobrar_en = ahora` (idempotente: si ya estaba, no lo pisa).
No afecta a la cocina: los platos pendientes siguen en la tele.
Si no hay sesión abierta: `409 SESION_NO_ABIERTA`.
Respuesta `datos`: `DatosMesaSola`.

### 3.10 `POST /api/mesa/[numero]/cobrar` — cobrar y liberar la mesa
Cuerpo (`CuerpoCobrar`):
```json
{ "comensales": 4, "descartar_borradores": false }
```
Reglas:
- Si hay borradores y `descartar_borradores` no es `true`: `409 HAY_BORRADORES`,
  `"Hay platos sin enviar. Mándalos a cocina o quítalos antes de cobrar."`
- Con `descartar_borradores: true` se borran los borradores y se cobra igual.
- Si la sesión **no tiene ningún item enviado** (solo borradores, o nada), cobrar está
  prohibido: `409 SESION_NO_ABIERTA` con
  `"Esa mesa no consumió nada. Usa 'Liberar mesa'."` Para eso está `/liberar` (§3.12).
  **Nunca se archiva una venta de S/ 0.00.**
- Efectos en un solo `batch()`:
  1. `total_centavos` = suma de `cantidad * precio_centavos` de los items **no borrador y
     no anulados**;
  2. `cerrada_en = ahora`; `rotacion_ms = ahora - abierta_en`;
  3. `fecha_local`, `hora_local` y `jornada_local` calculados en `America/Lima`;
  4. `comensales` si vino en el cuerpo;
  5. se completan todas las comandas vivas de la sesión (`completada_en = ahora`) para que
     nada quede colgado en la tele.
- **Los items que siguieran en `PEDIDO` se quedan en `PEDIDO`.** No se los marca
  entregados: nadie los entregó. Su `tiempo_cocina_ms` queda `NULL` (§1.5).
- Después de esto la mesa queda `LIBRE` y su rotación cerrada.

Respuesta `datos`: `DatosCobrar`.

### 3.11 `POST /api/mesa/[numero]/comensales` — anotar cuántos comen
Cuerpo (`CuerpoComensales`): `{ "comensales": 6 }` (o `null` para borrar).
Rango válido 1..30. Respuesta `datos`: `DatosMesaSola`.

### 3.12 `POST /api/mesa/[numero]/liberar` — soltar una mesa abierta por error
Cuerpo: `{}`. Existe porque abrir la mesa equivocada es el error más común del turno, y
sin esto la mesa se queda ocupada con un fantasma o hay que archivar una venta de cero.

- Permitido **solo** si la sesión abierta no tiene ningún item enviado (puede tener
  borradores). Si tiene consumo: `409 MESA_CON_CONSUMO`,
  `"Esa mesa ya consumió. Tienes que cobrarla."`
- Efecto: se borran los borradores y se borra la sesión (§1.1). No se archiva venta.
- Si no hay sesión abierta, responde `200` sin hacer nada (idempotente).

Respuesta `datos`: `DatosMesaSola`.

### 3.13 `GET /api/cocina` — lectura de la tele
Poll cada 3 s. **Solo lectura. Nunca precios, nunca totales, nunca bebidas.**
`datos`: `DatosCocina`.

```json
{
  "hora_local": "13:13",
  "comandas": [
    {
      "id": 88, "mesa_numero": 3, "enviada_en": 1786500060000,
      "hora_local": "13:01", "minutos": 12, "edad": "AMBAR",
      "items": [
        { "id": 501, "codigo": "tarde-lomo-saltado",
          "foto_actualizada_en": 1786500055000,
          "nombre": "Lomo saltado", "cantidad": 1,
          "nota": "sin ají", "editado": true, "entregado": false, "anulado": false }
      ]
    }
  ]
}
```
- Orden: `enviada_en` ascendente (la más vieja primero, arriba a la izquierda).
- Una comanda aparece si y solo si tiene al menos un plato vivo en `PEDIDO`, o una
  anulación de menos de `GRACIA_ANULADO_MS`.
- Los platos ya entregados de esa misma comanda **sí se incluyen** con `entregado: true`,
  para que el cocinero vea la comanda completa; la interfaz los muestra atenuados y
  tachados. Los anulados se muestran tachados y con la palabra `ANULADO`.
- El `datos.hora_local` de nivel superior es el reloj del servidor y se pinta grande en la
  cabecera de la tele: si esa hora se congela, el personal ve al toque que la pantalla se
  quedó pegada (riesgo declarado en la especificación).
- `foto_actualizada_en` se resuelve con `LEFT JOIN` por el `codigo` congelado del item. Es
  `null` si el producto ya no existe. No contiene ni permite deducir precios o totales.
- `FotoPlato` encierra toda imagen en un marco visual **4:3 fijo**. Por compatibilidad con
  el Chromium viejo de la tele, la proporción se construye con un hijo `position: relative`
  y `padding-top: 75%`; queda prohibido sustituirlo por la propiedad CSS `aspect-ratio`.
  La imagen ocupa el marco con posición absoluta y `object-fit: cover`: se recorta, nunca
  se estira, y su proporción original no puede cambiar el alto del renglón.

### 3.14 `GET /api/carta` — carta vigente
`datos`: `DatosCarta`. Devuelve las tres cartas agrupadas dinámicamente por categoría y
ordenadas A–Z. Excluye `activo:false`, pero conserva los agotados con `agotado:true` para
mostrarlos tachados. En `/mesa/N` se refresca dentro del mismo ciclo de 5 segundos del
sondeo de mesa; no tiene temporizador separado.

### 3.14 bis Endpoints de categorías

- `GET /api/categorias`: activas por `orden`.
- `POST /api/categorias`: `{nombre, va_a_cocina, orden?}`.
- `PATCH /api/categorias/[codigo]`: nombre, destino y orden completos.
- `DELETE /api/categorias/[codigo]`: solo personalizadas con cero productos; las tres
  iniciales están protegidas.

### 3.15 Lógica de turno (idéntica en servidor y navegador)

Archivo `src/lib/turno.ts`. **Debe implementarse exactamente así.**

```ts
import { ZONA_HORARIA, CORTE_JORNADA_HORAS } from './constantes';
import type { DiaLima, PartesLima, SugerenciaCarta, CartaId } from './tipos';

const FMT = new Intl.DateTimeFormat('es-PE', {
  timeZone: ZONA_HORARIA, weekday: 'long', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

const DIAS: readonly DiaLima[] = [
  'domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'
];

/** Partes crudas de un instante en Lima. No exportada: usar partesLima(). */
function crudo(ms: number) {
  const p = Object.fromEntries(
    FMT.formatToParts(new Date(ms)).map((x) => [x.type, x.value])
  ) as Record<string, string>;

  const dia = p.weekday
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');   // 'miércoles' -> 'miercoles'
  if (!DIAS.includes(dia as DiaLima)) {
    throw new Error(`No pude reconocer el día de Lima: "${p.weekday}"`);
  }

  // hourCycle 'h23' devuelve 00..23, pero algunas versiones de ICU sueltan '24'
  // a medianoche y no siempre rellenan a dos dígitos. Se normaliza a mano.
  let hh = p.hour.padStart(2, '0');
  if (hh === '24') hh = '00';
  const mm = p.minute.padStart(2, '0');

  return {
    dia: dia as DiaLima,
    fecha_local: `${p.year}-${p.month.padStart(2, '0')}-${p.day.padStart(2, '0')}`,
    hora_local: `${hh}:${mm}`,
    minutos_del_dia: Number(hh) * 60 + Number(mm)
  };
}

/** Descompone un epoch ms en las partes de fecha/hora de Lima. */
export function partesLima(ahoraMs: number): PartesLima {
  const hoy = crudo(ahoraMs);
  const jornada = crudo(ahoraMs - CORTE_JORNADA_HORAS * 60 * 60 * 1000).fecha_local;
  return { ...hoy, jornada_local: jornada };
}

const NOMBRE_CARTA: Record<CartaId, string> = {
  TARDE: 'Turno Tarde', NOCHE: 'Turno Noche', DOMINGOS: 'Domingos Criollos'
};

export function sugerirCarta(ahoraMs: number): SugerenciaCarta {
  const p = partesLima(ahoraMs);
  let carta_id: CartaId | null;
  let sin_servicio = false;

  if (p.dia === 'domingo') {
    carta_id = 'DOMINGOS';                      // el día manda sobre la hora
  } else if (p.dia === 'sabado') {
    carta_id = null; sin_servicio = true;       // no se atiende
  } else if (p.minutos_del_dia >= 690 && p.minutos_del_dia <= 1139) {
    carta_id = 'TARDE';                         // 11:30 - 18:59
  } else {
    carta_id = 'NOCHE';                         // 19:00 - 11:29, cruza medianoche
  }

  const motivo = sin_servicio
    ? `Hoy no hay servicio (${p.dia}, ${p.hora_local})`
    : `${NOMBRE_CARTA[carta_id as CartaId]} (${p.dia}, ${p.hora_local})`;

  return { carta_id, sin_servicio, dia: p.dia, hora_local: p.hora_local,
           fecha_local: p.fecha_local, jornada_local: p.jornada_local, motivo };
}
```

Selección de carta, en este orden exacto (**el día manda sobre la hora**):

| Orden | Condición | Resultado |
|---|---|---|
| 1 | `dia === 'domingo'` | `DOMINGOS`, `sin_servicio: false` |
| 2 | `dia === 'sabado'` | `carta_id: null`, `sin_servicio: true` |
| 3 | `690 <= minutos_del_dia <= 1139` (11:30–18:59) | `TARDE` |
| 4 | resto (19:00–23:59 y 00:00–11:29) | `NOCHE` |

Verificación de los bordes, que es donde se rompen estas cosas:
`11:29 → 689 → NOCHE`; `11:30 → 690 → TARDE`; `18:59 → 1139 → TARDE`;
`19:00 → 1140 → NOCHE`; `23:59 → 1439 → NOCHE`; `00:00 → 0 → NOCHE`.
El turno noche **cruza medianoche sin cortarse**: a las 00:00 de un martes la carta sigue
siendo `NOCHE`, porque la regla es por rango abierto, no por "hasta el fin del día".
Entre las 15:30 y las 19:00 el local está cerrado pero la carta sigue siendo `TARDE`, tal
como pide la especificación, para poder cerrar cuentas de mesas todavía ocupadas.

**Los dos bordes incómodos, resueltos explícitamente:**
- A las 00:00 del **sábado** (después del servicio de viernes noche) la sugerencia salta a
  `sin_servicio`. A las 00:00 del **domingo** (después de un evento de sábado) salta a
  `DOMINGOS`. En ambos casos **entregar, editar, anular, cobrar y liberar siguen
  funcionando**: `sin_servicio` solo condiciona *agregar* items. Una mesa abierta jamás
  queda trabada por el cambio de día.
- Para que además se pueda **seguir pidiendo** después de medianoche, el cambio manual de
  carta se ancla a la **jornada**, no a la fecha de calendario (abajo).

**Cambio manual de carta:** botón discreto `"Cambiar carta"` en la cabecera del mesero.
Guarda en `localStorage`, clave `sabores.carta_manual`, un `CartaManual`:
```json
{ "carta_id": "NOCHE", "jornada_local": "2026-08-07", "fijado_en": 1786500000000 }
```
- El override vale mientras `jornada_local` coincida con la jornada actual. Como la jornada
  no cambia a medianoche sino a las 06:00, **un override puesto un viernes a las 20:00
  sigue vigente ese mismo viernes a las 00:40**. La revisión anterior lo ataba a
  `fecha_local` y a 6 horas de vigencia: el override se caía solo justo en mitad del
  servicio de noche y el mesero se quedaba con la carta equivocada.
- Fuera de su jornada, el override se ignora **y se borra** de `localStorage`.
- Junto al selector hay siempre `"Volver a la carta automática"`, que lo borra a mano.
- El sábado (y en cualquier momento con `sin_servicio: true`) el override es **obligatorio**
  para poder agregar items.
- El override es solo del navegador que lo puso: no se comparte entre meseros y el servidor
  no lo conoce. El servidor valida únicamente que el `codigo` pertenezca al `carta_id`
  recibido, así que un mesero puede vender un plato de la carta de tarde un domingo sin
  problema. El item guarda el `carta_id` con el que se vendió.

---

## 4. FORMA DEL ARCHIVO DE CARTA

Archivo **`src/lib/carta.ts`**. Es el único archivo que el cliente edita a mano.
Debe leerse como una lista de precios, no como código. Los platos de abajo son **ejemplos
para reemplazar**.

```ts
// =====================================================================
//  LA CARTA DE SABORES ANDINOS
//
//  Este es el ÚNICO archivo que hay que tocar para cambiar la carta.
//
//  CÓMO SE EDITA
//  1. Cada plato es una línea:      { nombre: 'Lomo saltado', precio: 24 },
//  2. El precio va en SOLES.        18.5  significa  S/ 18.50
//  3. Para sacar algo que se acabó, agrégale  activo: false  :
//        { nombre: 'Cuy frito', precio: 35, activo: false },
//     (no lo borres: si lo borras, se pierde de las listas para siempre)
//  4. Respeta las comas al final de cada línea y las comillas del nombre.
//  5. Si el nombre lleva apóstrofo, escríbelo así:  'Papa a la huancaína'
//  6. El orden en que escribas no importa: la app los ordena de la A a la Z.
//
//  OJO: ningún plato se repite entre las tres cartas.
//  Los precios de pedidos ya cobrados NO cambian aunque cambies esta lista.
// =====================================================================

import type { CartaId, Carta, ConfigCarta, Producto } from './tipos';

export const CARTA_CONFIG: ConfigCarta = {
  TARDE: {
    nombre: 'Turno Tarde',
    platos: [
      { nombre: 'Ají de gallina', precio: 18 },
      { nombre: 'Caldo de gallina', precio: 15 },
      { nombre: 'Chicharrón con mote', precio: 22 },
      { nombre: 'Lomo saltado', precio: 24 },
      { nombre: 'Seco de res con frejoles', precio: 21 }
    ],
    bebidas: [
      { nombre: 'Chicha morada (jarra)', precio: 12 },
      { nombre: 'Chicha morada (vaso)', precio: 5 },
      { nombre: 'Gaseosa personal', precio: 4 },
      { nombre: 'Limonada (jarra)', precio: 14 }
    ]
  },
  NOCHE: {
    nombre: 'Turno Noche',
    platos: [
      { nombre: 'Anticuchos con papa', precio: 20 },
      { nombre: 'Pollo a la brasa (1/4)', precio: 16 },
      { nombre: 'Salchipapa especial', precio: 14 },
      { nombre: 'Sopa criolla', precio: 13 },
      { nombre: 'Tallarín saltado', precio: 19 }
    ],
    bebidas: [
      { nombre: 'Cerveza grande', precio: 12 },
      { nombre: 'Emoliente', precio: 4 },
      { nombre: 'Gaseosa litro', precio: 8 },
      { nombre: 'Té', precio: 3 }
    ]
  },
  DOMINGOS: {
    nombre: 'Domingos Criollos',
    platos: [
      { nombre: 'Arroz con pato', precio: 28 },
      { nombre: 'Cabrito norteño', precio: 30 },
      { nombre: 'Cuy frito con papa', precio: 35 },
      { nombre: 'Pachamanca a la olla', precio: 32 },
      { nombre: 'Shámbar', precio: 18 }
    ],
    bebidas: [
      { nombre: 'Chicha de jora', precio: 8 },
      { nombre: 'Jugo de maracuyá', precio: 7 },
      { nombre: 'Refresco de cebada (jarra)', precio: 10 }
    ]
  }
};
```

### 4.1 Normalización (misma función en todos lados)

En el mismo archivo, debajo de `CARTA_CONFIG`:

```ts
/** 'Cuy frito con papá' -> 'domingos-cuy-frito-con-papa'. NO cambiar: define los códigos. */
export function aCodigo(cartaId: CartaId, nombre: string): string {
  const base = nombre
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')  // quita tildes
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')                        // todo lo demás es guion
    .replace(/^-+|-+$/g, '');                           // sin guiones en los extremos
  return `${cartaId.toLowerCase()}-${base}`;
}

/** Devuelve la carta ya normalizada: códigos resueltos, céntimos y orden A–Z. */
export function obtenerCarta(id: CartaId, incluirInactivos?: boolean): Carta;

/** Busca un producto por código dentro de una carta. null si no existe o está inactivo. */
export function buscarProducto(id: CartaId, codigo: string): Producto | null;

/** Valida las tres cartas. Se llama una sola vez al cargar el módulo. */
export function validarCarta(): void;
```

Reglas de normalización, obligatorias:
- `precio_centavos = Math.round(precio * 100)`.
- `activo` ausente equivale a `true`.
- `codigo` explícito gana sobre el calculado.
- Esta subsección describe la carta estática anterior a 0003 y queda solo como historial.
  La fuente actual es `productos_carta.tipo` contra `categorias_producto.codigo`.
- Orden alfabético con
  `a.nombre.localeCompare(b.nombre, 'es-PE', { sensitivity: 'base', numeric: true })`.

`validarCarta()` se ejecuta al importar el módulo y **hace fallar la app al arrancar**, con
mensaje en español, si:
- dos productos de la misma carta generan el mismo `codigo`
  (`"Dos productos de la carta Turno Tarde generan el mismo código: 'tarde-te'. Cámbiale el nombre a uno."`);
- un `precio` no es un número finito ≥ 0;
- un `nombre` queda vacío después de normalizar;
- un mismo nombre aparece en dos cartas distintas (la especificación exige que ninguna
  lista se repita; el mensaje es una advertencia bloqueante para que nadie duplique un
  plato por descuido).

Nunca falla en silencio y nunca se cae en mitad del servicio: si la carta está mal
escrita, la app no arranca y el error se ve al desplegar.

---

## 5. TOKENS DE DISEÑO CSS

Archivo **`src/lib/estilos/tokens.css`**, importado una sola vez en
`src/routes/+layout.svelte`.

Hay **dos escalas**, elegidas por la ruta y no por el ancho de pantalla: una tele y un
celular pueden tener anchos parecidos, pero se leen a 2 metros y a 30 centímetros. El
atributo `data-escala` va en `<html>` y lo pone **el servidor** en
`src/hooks.server.ts` (§6.2), no un `onMount`: así la tele nunca muestra un parpadeo de
letra chica al cargar. Ningún componente escribe tamaños en px directos: solo variables.

```css
/* ===================================================================
   TOKENS — Sabores Andinos
   Escala CELULAR = por defecto. Escala TV = [data-escala="tv"].
   =================================================================== */
:root {
  /* --- Tipografía --- */
  --fuente: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --peso-normal: 400;
  --peso-medio: 600;
  --peso-fuerte: 800;

  /* --- Paleta base (CELULAR, fondo claro, alto contraste bajo sol) --- */
  --color-fondo:          #F5F4F1;
  --color-superficie:     #FFFFFF;
  --color-superficie-2:   #EFEDE8;
  --color-borde:          #D6D1C7;
  --color-texto:          #1B1917;
  --color-texto-suave:    #57534E;
  --color-texto-inverso:  #FFFFFF;

  /* Marca: terracota andina */
  --color-primario:       #B4521A;
  --color-primario-fuerte:#8F3F12;
  --color-primario-suave: #FBEDE4;

  --color-exito:          #15803D;
  --color-aviso:          #B45309;
  --color-peligro:        #C2261C;
  --color-peligro-suave:  #FDECEA;

  /* --- Estados de MESA (deliberadamente sin rojo ni ámbar,
         para no confundirse con la antigüedad de comanda) --- */
  --mesa-libre:            #A8A29E;
  --mesa-libre-fondo:      #F1EFEC;
  --mesa-en-cocina:        #1D4ED8;
  --mesa-en-cocina-fondo:  #E4EBFD;
  --mesa-comiendo:         #15803D;
  --mesa-comiendo-fondo:   #E4F2E9;
  --mesa-por-cobrar:       #6D28D9;
  --mesa-por-cobrar-fondo: #EFE7FD;

  /* --- Antigüedad de COMANDA: verde 0-9, ámbar 10-19, rojo 20+ --- */
  --edad-verde:        #16A34A;
  --edad-verde-fondo:  #E7F6EC;
  --edad-ambar:        #D97706;
  --edad-ambar-fondo:  #FDF1DF;
  --edad-rojo:         #DC2626;
  --edad-rojo-fondo:   #FDE8E8;

  /* --- Tipografía, escala CELULAR --- */
  --txt-xs:   0.75rem;   /* 12px — etiquetas mínimas */
  --txt-sm:   0.875rem;  /* 14px — notas, metadatos */
  --txt-base: 1rem;      /* 16px — texto general */
  --txt-lg:   1.25rem;   /* 20px — nombre de plato */
  --txt-xl:   1.5rem;    /* 24px — total, número de mesa */
  --txt-2xl:  1.875rem;  /* 30px — títulos */
  --txt-3xl:  2.25rem;   /* 36px — número grande de mesa en la cuadrícula */
  --txt-minutos: 1.25rem;

  /* --- Espaciado, escala CELULAR (múltiplos de 4) --- */
  --esp-1: 4px;  --esp-2: 8px;  --esp-3: 12px;
  --esp-4: 16px; --esp-5: 24px; --esp-6: 32px; --esp-7: 48px;

  /* --- Tamaños táctiles (dedo de mesero apurado) --- */
  --toque-minimo:     48px;   /* nada tocable mide menos que esto */
  --alto-boton:       56px;
  --alto-boton-grande:64px;   /* "Enviar a cocina" */
  --alto-fila-plato:  64px;

  /* --- Formas y sombras --- */
  --radio-sm: 8px; --radio-md: 12px; --radio-lg: 16px;
  --borde-grueso: 3px;
  --sombra-1: 0 1px 2px rgba(0,0,0,.08);
  --sombra-2: 0 4px 12px rgba(0,0,0,.12);

  /* --- Capas --- */
  --z-barra-inferior: 50;
  --z-hoja: 100;
  --z-aviso: 200;

  /* --- Cuadrículas --- */
  --columnas-salon: 2;    /* celular vertical */
  --columnas-cocina: 3;   /* la tele SIEMPRE 3 columnas */
  --filas-cocina: 3;      /* 3 x 3 = 9 tarjetas por página */

  /* --- Movimiento --- */
  --transicion: 120ms ease-out;
  --parpadeo-duracion: 1.1s;
}

/* ===================================================================
   ESCALA SMART TV — legible a 2 metros, fondo oscuro, sin interacción.
   Base de referencia: pantalla de 1920x1080 vista desde 2 m.
   =================================================================== */
[data-escala="tv"] {
  --color-fondo:        #0B0F14;
  --color-superficie:   #161C24;
  --color-superficie-2: #1F2833;
  --color-borde:        #2C3844;
  --color-texto:        #F7FAFC;
  --color-texto-suave:  #A9B4C0;

  /* Sobre fondo oscuro los colores de antigüedad se saturan más */
  --edad-verde:        #34D399;
  --edad-verde-fondo:  #0F2A20;
  --edad-ambar:        #FBBF24;
  --edad-ambar-fondo:  #33260A;
  --edad-rojo:         #FB7185;
  --edad-rojo-fondo:   #3A1119;

  /* Tipografía TV: el escalón mínimo legible a 2 m es 24px */
  --txt-xs:   1.25rem;   /* 20px */
  --txt-sm:   1.5rem;    /* 24px — nota del plato */
  --txt-base: 1.75rem;   /* 28px */
  --txt-lg:   2.25rem;   /* 36px — nombre del plato */
  --txt-xl:   2.75rem;   /* 44px — cantidad */
  --txt-2xl:  3.5rem;    /* 56px */
  --txt-3xl:  4rem;      /* 64px — número de mesa */
  --txt-minutos: 3rem;   /* 48px — minutos transcurridos */

  --esp-1: 8px;  --esp-2: 12px; --esp-3: 20px;
  --esp-4: 28px; --esp-5: 40px; --esp-6: 56px; --esp-7: 80px;

  --radio-md: 16px; --radio-lg: 24px;
  --borde-grueso: 8px;          /* el borde de color se ve a 2 metros */
  --sombra-1: none; --sombra-2: none;

  /* La tele nunca necesita elementos táctiles */
  --toque-minimo: 0px;
  --alto-boton: auto;
  --alto-fila-plato: auto;
}

/* ===================================================================
   MOVIMIENTO REDUCIDO — obligatorio
   =================================================================== */
@keyframes parpadeo-olvido {
  0%, 100% { background-color: transparent; }
  50%      { background-color: var(--color-peligro-suave); }
}
.olvido { animation: parpadeo-olvido var(--parpadeo-duracion) ease-in-out infinite; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
  }
  /* El aviso de olvido deja de parpadear y se marca con borde y texto */
  .olvido { animation: none !important; outline: var(--borde-grueso) solid var(--color-peligro); }
}
```

### 5.1 Reglas de uso

- Vista cocina: `<html data-escala="tv">`, fondo `--color-fondo`, cuadrícula de
  `--columnas-cocina` columnas, borde de tarjeta
  `var(--borde-grueso) solid var(--edad-…)` según `edad`.
- El aviso de olvido (`.olvido`) se usa **solo** en la vista del mesero. Nunca en la tele.
- Contraste mínimo 4.5:1 para texto normal. Los pares de arriba ya lo cumplen.
- Prohibido `position: fixed` en la tele (algunos navegadores de smart TV lo rompen tras
  horas). La cocina usa flujo normal con `overflow: hidden` en el contenedor.
- En el celular, la barra inferior (total + botones) sí es `position: sticky; bottom: 0`.
- La marca `(editado)` y la palabra `ANULADO` van en `--color-peligro` (celular) y en
  `--edad-rojo` (tele).

### 5.2 Desborde de la tele (la tele no tiene mouse ni teclado)

Con 11 mesas es perfectamente posible pasar de 9 comandas vivas. `overflow: hidden` sin más
haría que las tarjetas 10 en adelante fueran **invisibles para siempre**: la cocina dejaría
de ver pedidos y nadie se enteraría. Regla obligatoria:

- La cuadrícula es de `--columnas-cocina` × `--filas-cocina` = `TARJETAS_POR_PAGINA_COCINA`
  (9) tarjetas por página, ordenadas de la más vieja a la más nueva.
- Si hay más de 9 comandas vivas, la vista **rota de página** cada
  `ROTACION_PAGINA_COCINA_MS` (12 s) mediante un cambio instantáneo de contenido, sin
  animación ni transición de ningún tipo — por eso es compatible con
  `prefers-reduced-motion` sin excepción alguna.
- En la cabecera se muestra `"Página 2 de 3"` solo cuando hay más de una página.
- Al recibir datos nuevos, si el número de páginas se reduce por debajo de la página
  actual, se vuelve a la página 1.
- La página 1 (las comandas más viejas, las rojas) es la que más tiempo se ve: cuando el
  total baja de 10, la rotación se detiene sola.

---

## 6. MAPA DE ARCHIVOS

> **Nota:** este mapa corresponde a una revisión anterior (etapa 1) y **no lista los
> módulos posteriores** (egresos, panel de ventas, fotos R2, categorías, "se acabó"
> temporal) ni la estructura actual de `docs/`. Para el árbol de archivos y el inventario
> de endpoints al día, ver [`HANDOFF.md`](HANDOFF.md). Se conserva por su valor descriptivo
> de las convenciones (dónde vive el SQL, la separación cliente/servidor, etc.).

Raíz del proyecto (nombre del directorio a elección de cada quien).

```
nexo-restaurant/
├── package.json                      Dependencias y scripts. Sin librerías de UI.
├── svelte.config.js                  adapter-cloudflare, alias $lib.
├── vite.config.ts                    Config estándar de SvelteKit.
├── tsconfig.json                     strict: true. Obligatorio.
├── wrangler.toml                     Binding D1 llamado DB, base 'nexo_restaurant'.
├── .gitignore
├── docs/
│   └── CONTRATO.md                   ESTE archivo. Norma para todos los agentes.
├── migrations/
│   └── 0001_esquema.sql              Esquema de §1.2, tal cual, con sus inserts de mesas.
├── static/
│   ├── favicon.png
│   └── manifest.webmanifest          Para "agregar a pantalla de inicio" en Android.
└── src/
    ├── app.d.ts                      Tipa platform.env.DB como D1Database.
    ├── app.html                      <html lang="es" data-escala="%escala%">.
    ├── hooks.server.ts               §6.2. Reemplaza %escala% según la ruta.
    ├── lib/
    │   ├── tipos.ts                  §2. Tipos compartidos. Sin lógica.
    │   ├── constantes.ts             §2.1. Umbrales, intervalos, notas frecuentes.
    │   ├── carta.ts                  §4. LO ÚNICO que edita el cliente + normalización.
    │   ├── turno.ts                  §3.15. partesLima(), sugerirCarta().
    │   ├── cartaManual.ts            §3.15. Override en localStorage (solo navegador).
    │   ├── dinero.ts                 formatearSoles() -> 'S/ 18.50'.
    │   ├── tiempo.ts                 minutosDesde(), edadComanda(), hayOlvido().
    │   ├── estilos/
    │   │   ├── tokens.css            §5. Variables. Se importa una sola vez.
    │   │   └── base.css              Reset, tipografía base, foco visible.
    │   ├── servidor/                 Solo se importa desde +server.ts / +page.server.ts.
    │   │   ├── db.ts                 Acceso al binding D1 y helper de batch().
    │   │   ├── consultas.ts          Las consultas SQL de §1.3, tipadas. Aquí y solo
    │   │   │                         aquí se convierte INTEGER 0/1 a boolean.
    │   │   ├── sesiones.ts           Abrir sesión, derivar EstadoMesa, cobrar, liberar.
    │   │   ├── comandas.ts           Crear comanda, recalcular completada_en.
    │   │   ├── items.ts              Agregar, editar, entregar, anular, borrar borrador.
    │   │   └── respuesta.ts          ok(datos) y falla(codigo, mensaje) del sobre §2.
    │   ├── cliente/
    │   │   ├── sondeo.ts             Polling con setTimeout encadenado, pausa si la
    │   │   │                         pestaña no está visible, reintento 3→6→12→30 s.
    │   │   └── almacen.ts            Estado reactivo (runas de Svelte 5) de salón y mesa.
    │   └── componentes/
    │       ├── TarjetaMesa.svelte        Celda de la cuadrícula del salón.
    │       ├── FilaItem.svelte           Renglón de plato pedido: (editado), ANULADO,
    │       │                             olvido, entregar y lápiz de edición.
    │       ├── ListaCarta.svelte         Carta del turno, platos agrupados A–Z.
    │       ├── HojaEditarItem.svelte     Cantidad, notas frecuentes, campo libre, anular.
    │       ├── BarraInferior.svelte      Total + Enviar a cocina + Bebidas + Cobrar.
    │       ├── SelectorCarta.svelte      Botón discreto de cambio manual de carta.
    │       ├── AvisoSabado.svelte        'Hoy no hay servicio' + elección manual.
    │       └── TarjetaComanda.svelte     Tarjeta de la tele (solo lectura, sin precios).
    └── routes/
        ├── +layout.svelte            Importa tokens.css y base.css.
        ├── +page.svelte              MESERO — Pantalla 1: salón con las 11 mesas.
        ├── mesa/[numero]/+page.svelte MESERO — Pantalla 2: mesa abierta.
        ├── cocina/
        │   └── +page.svelte          COCINA — cuadrícula 3x3, refresco 3 s, paginación.
        └── api/
            ├── estado/+server.ts                  GET  §3.1
            ├── carta/+server.ts                   GET  §3.14
            ├── cocina/+server.ts                  GET  §3.13
            ├── mesa/[numero]/+server.ts           GET  §3.2
            ├── mesa/[numero]/items/+server.ts     POST §3.3
            ├── mesa/[numero]/enviar/+server.ts    POST §3.6
            ├── mesa/[numero]/por-cobrar/+server.ts POST §3.9
            ├── mesa/[numero]/cobrar/+server.ts    POST §3.10
            ├── mesa/[numero]/comensales/+server.ts POST §3.11
            ├── mesa/[numero]/liberar/+server.ts   POST §3.12
            └── items/[id]/
                ├── +server.ts                     PATCH §3.4 · DELETE §3.5
                ├── entregado/+server.ts           POST §3.7
                └── anular/+server.ts              POST §3.8
```

### 6.1 Configuración de plataforma

`wrangler.toml`:
```toml
name = "nexo-restaurant"
compatibility_date = "2025-01-01"
pages_build_output_dir = ".svelte-kit/cloudflare"

# Binding de producción
[[d1_databases]]
binding = "DB"
database_name = "nexo_restaurant"
database_id = "PENDIENTE-crear-con-wrangler-d1-create"

# Cloudflare Pages necesita el binding declarado también para el entorno de vista previa;
# si falta, los despliegues de preview arrancan sin base y fallan en tiempo de ejecución.
[[env.preview.d1_databases]]
binding = "DB"
database_name = "nexo_restaurant"
database_id = "PENDIENTE-crear-con-wrangler-d1-create"
```

`src/app.d.ts`:
```ts
declare global {
  namespace App {
    interface Platform { env: { DB: D1Database }; }
  }
}
export {};
```

Node portátil: antes de cualquier `npm`/`npx`,
PowerShell `$env:Path = "C:\dev\node-portable;" + $env:Path`,
Bash `export PATH="/c/dev/node-portable:$PATH"`.
**Nunca comandos interactivos** (`npm init` sin `-y`, `npx sv create` sin flags,
`wrangler login`): cuelgan el proceso. Los archivos de configuración se escriben a mano.

### 6.2 Escala por ruta, decidida en el servidor

`src/app.html` lleva `<html lang="es" data-escala="%escala%">`, y `src/hooks.server.ts`:

```ts
import type { Handle } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
  const escala = event.url.pathname.startsWith('/cocina') ? 'tv' : 'celular';
  return resolve(event, {
    transformPageChunk: ({ html }) => html.replace('%escala%', escala)
  });
};
```

Un `+layout.svelte` no puede poner atributos en `<html>` sin un `onMount`, y un `onMount`
en la tele significa que el cocinero ve medio segundo de letra de celular en cada carga.
Por eso se resuelve en el servidor.

---

## 7. DERIVACIONES OBLIGATORIAS

Estas funciones se implementan una sola vez y se usan en todos lados. Si dos módulos las
calculan distinto, aparecen bugs invisibles.

### 7.1 Estado de la mesa (`src/lib/servidor/sesiones.ts`)

Se evalúa **en este orden**, el primero que aplica gana:

1. No hay sesión abierta → `LIBRE`, `sesion_id: null`, `tiene_borrador: false`.
2. Hay al menos un item con `va_a_cocina = 1`, en `PEDIDO` y no anulado → `EN_COCINA`.
3. `por_cobrar_en` no es NULL → `POR_COBRAR`.
4. Hay al menos un item enviado y no anulado (plato o bebida) → `COMIENDO`.
5. Solo hay borradores → `LIBRE` con `sesion_id` no nulo y `tiene_borrador: true`.

**No existe un quinto estado.** El caso 5 es una mesa que el mesero está anotando y todavía
no mandó nada: se pinta con el color de LIBRE pero con **borde punteado** y el total en
gris, para que se vea que hay algo empezado.

**Por qué `EN_COCINA` gana sobre `POR_COBRAR`** (invertido respecto de la revisión 1): el
pedido tardío. Una mesa pide la cuenta, y antes de pagar pide un chicharrón más. Con el
orden anterior, la mesa se quedaba `POR_COBRAR` mientras la cocina tenía trabajo pendiente,
que es exactamente lo que la especificación prohíbe ("un pedido tardío devuelve la mesa a
EN COCINA"). Además, §3.6 limpia `por_cobrar_en` cuando la comanda nueva lleva algún plato,
así que las dos reglas apuntan al mismo sitio. Un pedido tardío de solo bebidas no cambia
el estado: siguen por cobrar, y está bien.

**El pedido tardío, paso a paso, verificado contra el esquema:**
mesa 5 `COMIENDO` (todos sus platos entregados, comanda 88 con `completada_en` puesto) →
el mesero agrega un item (`BORRADOR`, misma sesión, `abierta_en` intacto) → toca "Enviar a
cocina" → nace la **comanda 91** con `enviada_en = ahora` y `completada_en = NULL`, y
`por_cobrar_en` se limpia → la consulta de cocina la trae porque tiene un plato vivo →
la tele muestra una tarjeta nueva **con el contador en 0** y la comanda 88 sigue sin
aparecer porque ya está completa → regla 2 → la mesa vuelve a `EN_COCINA`. Ninguna fila de
la comanda 88 se toca. Es representable, es la única lectura posible y no requiere ningún
estado nuevo.

### 7.2 Minutos y antigüedad (`src/lib/tiempo.ts`)

```ts
import { MINUTOS_AMBAR, MINUTOS_ROJO, MINUTOS_OLVIDO } from './constantes';
import type { EdadComanda } from './tipos';

export const minutosDesde = (desdeMs: number, ahoraMs: number) =>
  Math.max(0, Math.floor((ahoraMs - desdeMs) / 60_000));

export function edadComanda(minutos: number): EdadComanda {
  if (minutos >= MINUTOS_ROJO) return 'ROJO';   // 20+
  if (minutos >= MINUTOS_AMBAR) return 'AMBAR'; // 10..19
  return 'VERDE';                               // 0..9
}

/** Aviso de olvido: MÁS de 15 minutos, no 15 exactos. */
export const hayOlvido = (enviadoEnMs: number, ahoraMs: number) =>
  minutosDesde(enviadoEnMs, ahoraMs) > MINUTOS_OLVIDO;
```

- `alerta_olvido` de un item: `va_a_cocina && estado === 'PEDIDO' && !anulado &&
  hayOlvido(enviado_en, ahora_ms)`.
- `alerta_olvido` de una mesa: `true` si alguno de sus items la tiene.
- **Los minutos siempre se calculan contra `ahora_ms` del servidor**, no contra
  `Date.now()` del navegador. El navegador guarda
  `desfase = ahora_ms_del_servidor - Date.now()_al_recibir` y, entre sondeos, repinta los
  minutos cada `INTERPOLACION_MINUTOS_MS` (15 s) con `Date.now() + desfase`.
- Ese repintado usa **`setTimeout` encadenado, nunca `setInterval`** (§7.4). La revisión 1
  se contradecía en este punto.
- El navegador recalcula también `edad` con `edadComanda(minutos_interpolados)`: si no lo
  hiciera, una tarjeta se quedaría verde hasta el sondeo siguiente.

### 7.3 Dinero (`src/lib/dinero.ts`)

```ts
export const aCentavos = (soles: number) => Math.round(soles * 100);
export const formatearSoles = (centavos: number) =>
  `S/ ${(centavos / 100).toFixed(2)}`;   // siempre 2 decimales: 'S/ 18.50'
```
`aCentavos` se usa **solo** al normalizar `carta.ts`. En ningún otro lugar del sistema
existe un número con decimales que represente dinero.

### 7.4 Sondeo (`src/lib/cliente/sondeo.ts`)

- `setTimeout` encadenado, **nunca `setInterval`** (evita acumular peticiones si la red
  está lenta y evita fugas en la tele encendida ocho horas).
- Se pausa con `document.visibilityState === 'hidden'` y se reanuda al volver.
- Error de red: reintento con espera 3 → 6 → 12 → 30 s (tope), y banda visible
  `"Sin conexión — reintentando…"`. Al recuperarse, la banda desaparece sola.
- Cada respuesta trae `ahora_ms`: el desfase con el reloj local se recalcula en cada
  sondeo, así que un reloj torcido en la tele se corrige solo.
- La vista de cocina **nunca recarga la página entera** ni usa `<meta refresh>`.
  Se reemplazan solo los datos; las listas van con `{#each ... (comanda.id)}` y
  `{#each ... (item.id)}` para no recrear nodos y no acumular memoria.
- Cada `fetch` lleva `AbortController` con corte a los 10 s, para que una petición colgada
  no bloquee la cadena.

---

## 8. REGLAS DE INTERFAZ QUE SON CONTRATO

1. **Tres toques para el flujo principal:** mesa → plato → "Enviar a cocina". Tocar un
   plato de la carta lo agrega con cantidad 1 y sin nota. La cantidad, la nota, la edición
   y la anulación viven un nivel más abajo (hoja que sube desde abajo) y son opcionales.
   `"¿Cuántos comen?"` nunca bloquea el envío: es un campo opcional.
2. En la pantalla de mesa: arriba lo ya pedido, al medio la carta del turno, abajo fija la
   barra con total, "Enviar a cocina", "Agregar bebida" y "Cobrar y cerrar mesa".
3. Tocar un plato ya pedido lo marca **entregado**; el lápiz al costado abre la edición.
   Son dos zonas táctiles distintas, cada una de `--toque-minimo` como mínimo.
4. La descripción del plato se llama **"Descripción"** en la interfaz (el campo se llama
   `nota` en los datos). Campo vacío por defecto, con los botones de notas frecuentes de
   `NOTAS_FRECUENTES` y un campo libre debajo.
5. `(editado)` se muestra en rojo al lado del renglón, en el celular y en la tele. La
   tarjeta de la tele **no** se reordena ni reinicia sus minutos.
6. La cocina no tiene ni un botón. Ni recargar, ni configurar, ni sonido. Solo muestra:
   hora del servidor, número de mesa, hora de entrada, minutos, platos con cantidad y
   descripción, marca `(editado)`, marca `ANULADO`, e indicador de página si hace falta.
7. Las bebidas nunca llegan a `/api/cocina`. Se agregan desde su propio botón y siguen el
   mismo camino borrador → enviar que los platos: un solo camino de escritura, una sola
   exclusión, en el `JOIN` de §1.3.
8. Sábado (o `sin_servicio: true`): banda superior `"Hoy no hay servicio"` y no se puede
   **agregar** nada hasta elegir una carta a mano. Entregar, editar, anular, cobrar y
   liberar siguen habilitados siempre.
9. Textos de referencia (usar exactamente estos):
   "Enviar a cocina" · "Agregar bebida" · "Cobrar y cerrar mesa" · "Pidieron la cuenta" ·
   "Liberar mesa" · "Entregado" · "Anular plato" · "(editado)" · "ANULADO" ·
   "Sin conexión — reintentando…" · "Hoy no hay servicio" · "Cambiar carta" ·
   "Volver a la carta automática" · "¿Cuántos comen?" · "Descripción" ·
   "No hay nada nuevo que mandar a la cocina."
10. La vista del salón muestra en cada mesa: número grande, sillas, color de estado y total
    acumulado. Nada más.
11. Los botones que no se pueden deshacer ("Cobrar y cerrar mesa", "Liberar mesa",
    "Anular plato") piden una confirmación de un toque. El resto, no: el mesero está
    apurado.

---

## 9. LISTA DE VERIFICACIÓN ANTES DE DAR ALGO POR TERMINADO

- [ ] Cero `getHours()`, `getDay()`, `getDate()`, `getMonth()` fuera de `Intl` con
      `America/Lima`. Probar con el reloj del servidor en UTC a las 03:00 (= 22:00 de Lima
      del día anterior): la carta tiene que ser la de NOCHE del día correcto.
- [ ] Cero `Audio`, `<audio>`, `AudioContext`, `navigator.vibrate` en todo el repo.
- [ ] Cero pantallas o endpoints de administración de carta, y cero exportación CSV.
- [ ] Cero precios en cualquier respuesta o pantalla de `/cocina`.
- [ ] Cero bebidas en cualquier respuesta o pantalla de `/cocina`.
- [ ] Cero `UPDATE` sobre `comandas.enviada_en` en todo el repositorio.
- [ ] Editar un item no cambia `enviada_en`, ni el orden, ni los minutos (probar con un
      caso real y mirar la tele).
- [ ] Un pedido tardío vuelve a abrir tarjeta en la tele con su propio contador en 0, y la
      mesa vuelve a `EN_COCINA` **incluso si ya se había tocado "Pidieron la cuenta"**.
- [ ] Desmarcar "entregado" reabre la comanda con su `enviada_en` original.
- [ ] Anular un plato lo saca de la cuenta, libera la tarjeta y se ve tachado 2 minutos en
      la tele.
- [ ] Cobrar deja la mesa `LIBRE` y guarda `fecha_local`, `hora_local`, `jornada_local`,
      `total_centavos`, `rotacion_ms` y `comensales`.
- [ ] Cobrar nunca inventa un `entregado_en`.
- [ ] Abrir una mesa por error y liberarla no deja sesión huérfana ni venta de S/ 0.00, y
      la rotación de la siguiente ocupación arranca desde cero.
- [ ] La consulta de archivo de §1.5 devuelve tiempo de cocina por plato y rotación por
      mesa para todos los servicios de prueba.
- [ ] Con 12 comandas vivas, la tele las muestra todas rotando páginas; ninguna queda
      invisible.
- [ ] `prefers-reduced-motion` apaga el parpadeo de olvido; la rotación de páginas de la
      tele no usa animación en ningún caso.
- [ ] Todo el texto visible está en español, sin una sola palabra en inglés.
- [ ] La tele aguanta 4 horas abierta sin crecer en memoria ni duplicar tarjetas.
- [ ] Con dos celulares abriendo la misma mesa a la vez no se crean dos sesiones.

---

## 10. REGISTRO DE LA AUDITORÍA (revisión 1 → revisión 2)

Se deja constancia de qué se corrigió, para que nadie "restaure" un defecto creyendo que
era una decisión.

| # | Defecto de la revisión 1 | Corrección |
|---|---|---|
| 1 | `POR_COBRAR` ganaba sobre `EN_COCINA` en la derivación de estado: un pedido tardío después de pedir la cuenta dejaba la mesa `POR_COBRAR` con la cocina trabajando. Contradice la especificación. | §7.1 reordenado + §3.6 limpia `por_cobrar_en` cuando la comanda nueva lleva platos. |
| 2 | El cliente mandaba `tipo` al agregar un item: un plato podía entrar como bebida y no llegar nunca a la cocina. | `tipo` sale de `CuerpoAgregarItem`; lo resuelve el servidor desde `carta.ts` (§0.8, §3.3, §4.1). |
| 3 | `comandas.cerrada_en` y `sesiones_mesa.cerrada_en` con el mismo nombre y significados distintos. | Renombrada a `comandas.completada_en`. |
| 4 | La consulta de cocina dependía de la caché `cerrada_en`; un camino de escritura olvidadizo dejaba pedidos invisibles. | La consulta usa `EXISTS` sobre `items`; la caché queda como optimización. |
| 5 | `overflow: hidden` en la tele sin paginación: con más de 9 comandas, las demás eran invisibles y sin mouse no había forma de verlas. | §5.2: 9 por página, rotación instantánea cada 12 s, indicador de página. |
| 6 | No había manera de anular un plato que la cocina no puede preparar: quedaba `PEDIDO` para siempre, retenía la tarjeta y se le cobraba al cliente. | Marca `items.anulado` + `POST /api/items/[id]/anular` (§1.4, §3.8). No se agrega ningún estado nuevo al ciclo del plato. |
| 7 | Una sesión abierta que se quedaba sin items seguía viva con `abierta_en` envejeciendo: la siguiente ocupación heredaba una rotación falsa. | §1.1 y §3.5: la sesión vacía se borra. |
| 8 | Cobrar una mesa que no consumió archivaba una venta de S/ 0.00. | `POST /api/mesa/[numero]/liberar` (§3.12) y `cobrar` la rechaza. |
| 9 | Al cobrar con platos sin entregar no se decía qué pasaba con ellos. | §3.10: se quedan en `PEDIDO`, `tiempo_cocina_ms` queda `NULL`; prohibido inventar `entregado_en`. |
| 10 | El override manual de carta se ataba a `fecha_local` y a 6 horas: se caía solo a medianoche, justo en mitad del turno noche. | Se ancla a `jornada_local` (corte a las 06:00), sin caducidad por horas (§3.15). |
| 11 | No existía el concepto de jornada de servicio: las ventas después de medianoche se archivaban con la fecha del día siguiente. | Columna `sesiones_mesa.jornada_local` (§1.2, §1.5). |
| 12 | `partesLima` devolvía `dia: string` mientras `SugerenciaCarta.dia` era `DiaLima`: no compila con `strict`. Además no rellenaba a dos dígitos ni contemplaba el `'24'` de algunas versiones de ICU. | §3.15 reescrito, tipado y con validación del día. |
| 13 | §7.2 mandaba interpolar minutos con `setInterval` y §7.4 prohibía `setInterval`. | Todo con `setTimeout` encadenado; el navegador recalcula también `edad`. |
| 14 | §3.7 devolvía `409` con el código `CUERPO_INVALIDO`, documentado como `400`. | Códigos nuevos `ITEM_NO_ENVIADO`, `ITEM_ANULADO`, `ITEM_YA_ENTREGADO`, `MESA_CON_CONSUMO`, `CARTA_INVALIDA`. |
| 15 | Sumar cantidades en un borrador repetido podía pasar de 99 y reventar el `CHECK` con un 500. | §3.3: se topa en 99. |
| 16 | `mesas.activa` filtraba la consulta del salón mientras la API prometía siempre 11 mesas. | Columna eliminada; siempre 11 mesas. |
| 17 | `items.sesion_id` con `ON DELETE CASCADE` sobre datos de venta. | Sin `CASCADE` en ninguna clave foránea. |
| 18 | §3.2 decía "si la mesa está libre, `sesion_id: null`", pero la regla 5 de §7.1 produce `LIBRE` con sesión abierta. | Aclarado en el DTO y en §3.2. |
| 19 | Las respuestas de cada endpoint no tenían tipo: cada agente iba a inventar el suyo. `cartas` era una tupla de 3 sin orden definido. | `DatosEstado`, `DatosMesa`, `DatosItem`, `DatosCocina`, `DatosCarta`, etc.; `cartas` pasa a `Record<CartaId, Carta>`. |
| 20 | `data-escala="tv"` se ponía desde un `+layout.svelte` de `/cocina`, que no puede tocar `<html>` sin `onMount`. | `src/hooks.server.ts` con `transformPageChunk` (§6.2). |
| 21 | `wrangler.toml` sin binding D1 para el entorno de vista previa. | Bloque `[[env.preview.d1_databases]]` (§6.1). |
| 22 | El `INSERT` de las 11 mesas no era idempotente. | `INSERT OR IGNORE`. |
| 23 | Faltaba una comprobación explícita de que los datos exigidos por la §8 de la especificación quedan guardados. | §1.5 con tabla campo por campo y consulta de archivo. |
| 24 | La tele podía congelarse sin que nadie lo notara (riesgo declarado en la especificación). | `DatosCocina.hora_local`: reloj del servidor en la cabecera de la tele. |
| 25 | `"Pedir la cuenta"` en el esquema vs `"Pidieron la cuenta"` en los textos. | Unificado a `"Pidieron la cuenta"`. |
| 26 | `editado_en`/`anulado_en` sin `CHECK` que los amarre a su marca. | `CHECK` agregados en §1.2. |
| 27 | No se decía si `platos_pendientes` contaba renglones o unidades. | Renglones, y de uso interno (§1.3). |
| 28 | `validarCarta()` solo cubría colisión de códigos. | También precios inválidos, nombres vacíos y platos repetidos entre cartas (§4.1). |
