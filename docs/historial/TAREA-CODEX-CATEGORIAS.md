> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — Categorías de producto configurables ("Porciones")

**Antes de empezar lee `docs/BRIEFING-PARA-OTRO-AGENTE.md`.**
Es la tarea más delicada del proyecto hasta ahora: reconstruye la tabla `items`, donde
viven todas las ventas. Léela entera antes de escribir una línea. **No toques nada más.**

---

## 0. ALCANCE

El dueño necesita una tercera categoría, **Porciones** (papas fritas, ensalada, arroz
extra, huevo, salsa, porción de pollo), y pidió explícitamente que **se puedan crear más
categorías en el futuro sin modificar el código**.

Por eso esto **no** es "agregar un valor más al `CHECK`". Es mover las categorías del
código a la base.

| Ya existe — **NO lo rehagas** | Qué cambia |
|---|---|
| `carta_id` (TARDE / NOCHE / DOMINGOS) | **Nada.** Es otro eje, no lo toques (§2) |
| Agotado temporal y su restauración | Nada, solo debe seguir funcionando |
| Fotos en la tele | Se amplía a toda categoría que vaya a cocina |
| Flujo del mesero de tres toques | Se mantiene. No le agregues pasos |

---

## 1. LA TRAMPA CENTRAL — léela dos veces

Hoy hay una sola pregunta escrita como `tipo = 'PLATO'`, y significa **cinco cosas
distintas** en `src/lib/servidor/consultas.ts`:

| Dónde | Qué decide |
|---|---|
| ~198 `platos_pendientes` | Si la mesa está `EN_COCINA` o ya `COMIENDO` |
| ~202 `pendiente_mas_viejo_en` | El parpadeo de olvido a los 15 minutos |
| ~379 `SQL_CONTAR_BORRADORES` | Cuántos borradores son platos |
| ~423 `completada_en` | Cuándo una comanda se da por completada |
| ~594/600/603 consulta de cocina | Qué tarjetas y renglones ve la tele |

Funciona **de casualidad**: hasta hoy "es plato" y "va a la cocina" eran lo mismo.

Una porción rompe esa coincidencia: es comida que la cocina prepara, pero no es un plato.
Y con categorías libres se rompe del todo — el día que el dueño cree "Postres", el
sistema tiene que saber si eso va a la cocina **sin que nadie programe nada**.

### La regla verdadera

Cada **categoría** declara si va a la cocina. Cada **item** congela esa respuesta al ser
pedido. Los cinco lugares de arriba dejan de preguntar `tipo = 'PLATO'` y pasan a
preguntar `i.va_a_cocina = 1`.

**Si te olvidas de uno solo de los cinco, sale un bug silencioso y difícil de ver** — por
ejemplo, una mesa que se queda en `COMIENDO` con una porción todavía sin salir de cocina,
o un plato que nunca dispara el aviso de olvido. Revisa los cinco.

---

## 2. `carta_id` y categoría son EJES DISTINTOS

No los mezcles. Un producto tiene las dos cosas a la vez:

```
carta_id   → TARDE / NOCHE / DOMINGOS   (en qué turno se vende)
categoría  → PLATO / BEBIDA / PORCION   (qué clase de producto es)
```

"Papas fritas de la carta Noche" es `carta_id = NOCHE`, `categoria = PORCION`.
**`carta_id` no se toca en esta tarea.**

---

## 3. Migración `migrations/0008_categorias.sql`

### 3.1 La tabla de categorías

```sql
CREATE TABLE categorias_producto (
  codigo          TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  va_a_cocina     INTEGER NOT NULL CHECK (va_a_cocina IN (0,1)),
  orden           INTEGER NOT NULL,
  activo          INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_en       INTEGER NOT NULL,
  actualizado_en  INTEGER NOT NULL
);

INSERT INTO categorias_producto
  (codigo, nombre, va_a_cocina, orden, activo, creado_en, actualizado_en)
VALUES
  ('PLATO',   'Platos',    1, 1, 1, unixepoch()*1000, unixepoch()*1000),
  ('BEBIDA',  'Bebidas',   0, 2, 1, unixepoch()*1000, unixepoch()*1000),
  ('PORCION', 'Porciones', 1, 3, 1, unixepoch()*1000, unixepoch()*1000);
```

Los códigos se dejan en **MAYÚSCULAS a propósito**: así los valores que ya viven en
`productos_carta.tipo` y `items.tipo` siguen siendo válidos y **no hay que reescribir ni
una fila de datos**.

`va_a_cocina` de Porciones es **1**: papas fritas, ensalada, arroz extra y huevo los
prepara alguien en la cocina.

### 3.2 Reconstruir las dos tablas — SQLite no deja otra forma

**SQLite no permite modificar ni quitar un `CHECK`.** Hay que recrear la tabla: crear la
nueva con el esquema correcto, copiar los datos, borrar la vieja y renombrar.

Afecta a dos tablas:

- **`productos_carta`** — su `tipo` tiene `CHECK (tipo IN ('PLATO','BEBIDA'))`
  (migración 0003). Al recrearla **no olvides** las columnas que le agregaron después:
  `foto_actualizada_en` (0006), `agotado_desde` y `agotado_hasta` (0007).
- **`items`** — su `tipo` tiene el mismo `CHECK` (migración 0001, línea 112).
  **Aquí viven todas las ventas.**

En las dos, `tipo` queda **sin `CHECK`**, apuntando por convención a
`categorias_producto.codigo`.

A `items` se le agrega además:

```sql
va_a_cocina INTEGER NOT NULL DEFAULT 1 CHECK (va_a_cocina IN (0,1))
```

y se rellena copiando lo que corresponde: los `tipo = 'BEBIDA'` van a **0**, el resto a
**1**.

### 3.3 El índice parcial que no puedes olvidar

En `migrations/0001_esquema.sql`, líneas 156-158, hay un índice **parcial** filtrado por
`tipo = 'PLATO'`:

```sql
ON items(comanda_id, enviado_en)
WHERE estado = 'PEDIDO' AND tipo = 'PLATO' AND anulado = 0;
```

Al recrear la tabla ese índice se pierde. **Vuélvelo a crear cambiando el filtro a
`va_a_cocina = 1`.** Si lo dejas con `tipo = 'PLATO'`, las porciones quedan fuera del
índice y la consulta de la cocina —que corre cada 3 segundos, ocho horas seguidas— pierde
su índice.

### 3.4 Antes de dar la migración por buena

Ejecuta esto en local y compara **antes y después**:

```sql
SELECT COUNT(*) FROM items;
SELECT tipo, COUNT(*) FROM items GROUP BY tipo;
SELECT COUNT(*) FROM productos_carta;
```

Los números tienen que ser **idénticos**. Si perdiste una fila, la migración está mal y no
se despliega.

---

## 4. Congelar en el item, como ya hace todo el sistema

`items` congela `nombre` y `precio_centavos`; `gastos` congela `nombre`, `categoria` y
`tipo_gasto`. Misma regla aquí: **`va_a_cocina` se copia al item cuando se pide**, no se
deduce con un JOIN.

Motivo: si el dueño cambia mañana "Porciones" a que no vaya a la cocina, **las porciones
ya pedidas tienen que seguir su curso**. Con un JOIN, un solo cambio haría desaparecer de
la tele platos que la cocina está preparando, en pleno servicio.

**Está prohibido** resolver `va_a_cocina` con un JOIN contra `categorias_producto` en la
consulta de cocina.

---

## 5. Endpoints de categorías

Sobre de respuesta de siempre, SQL solo en `consultas.ts`.

- **`GET /api/categorias`** — lista las activas, por `orden`
- **`POST /api/categorias`** — crea. Valida nombre (1-40), `va_a_cocina` booleano, código
  derivado del nombre igual que `aCodigo` de la carta, y que no se repita
- **`PATCH /api/categorias/[codigo]`** — edita nombre, `va_a_cocina` y `orden`
- **`DELETE /api/categorias/[codigo]`** — **solo si no tiene productos**. Si los tiene,
  rechaza con un mensaje que diga cuántos. Nunca borres productos en cascada

**Las tres categorías iniciales no se pueden borrar.** Márcalas como protegidas: el
sistema sin "Platos" no tiene sentido.

---

## 6. Dónde se aplica

### La consulta de cocina

`i.tipo = 'PLATO'` pasa a `i.va_a_cocina = 1`, en los tres puntos del `JOIN` y los
`EXISTS`. **Sigue sin devolver ni una columna de dinero** y la lista blanca del endpoint
se queda como está.

Actualiza el comentario grande de `consultas.ts` (~535) y el de
`src/routes/api/cocina/+server.ts`: hoy dicen que el filtro de bebidas es
`i.tipo = 'PLATO'`, y va a dejar de ser cierto.

### Los otros cuatro lugares del §1

Mismo cambio: `va_a_cocina = 1`.

### La carta del mesero

`agruparCartas` en `src/lib/carta.ts` devuelve hoy `{ platos: [], bebidas: [] }`, fijo.
Pasa a agrupar **por categoría, dinámicamente**, en el orden de `categorias_producto`.
Una categoría nueva tiene que aparecer sola, sin tocar código.

`ListaCarta.svelte` y la pantalla de mesa muestran un grupo por categoría.
**El flujo sigue siendo de tres toques: mesa → producto → enviar.** No agregues pasos ni
pantallas intermedias.

### `/carta` (administrar)

- El selector "Tipo" deja de ser `Plato / Bebida` fijo y se llena desde las categorías
- Una sección para **administrar categorías**: crear, renombrar, cambiar orden y marcar
  si va a la cocina. Sencilla, sin adornos — es lo que hace cierto el requisito del dueño
- Al cambiar `va_a_cocina` de una categoría, avisa en una línea que **solo afecta a lo que
  se pida de ahí en adelante**

### Fotos — NO LAS TOQUES

La subida de fotos sigue limitada a `tipo === 'PLATO'`, **exactamente como está hoy**.
Decisión del dueño: **las porciones no llevan foto.**

No la amplíes a las demás categorías ni la conviertas en una casilla configurable. Es
código que ya funciona y está verificado; déjalo quieto.

Consecuencia conocida y aceptada: en la tele, una porción se ve como texto, no como
imagen. El dueño lo sabe y lo eligió así.

### `/ventas` y el Excel

El desglose fijo "Platos / Bebidas" pasa a **una fila por categoría**, leídas de la tabla.
Las ventas viejas conservan su categoría congelada. Los totales no pueden cambiar por esta
tarea: si una venta sumaba S/ 120.00 antes, sigue sumando S/ 120.00.

---

## 7. Cómo verificar

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
$env:CI = "true"
cd "C:\dev\nexo-restaurant"
npm run base:local
npm run revisar     # 0 errores, 0 advertencias
npm run build       # exit 0
npm run dev
```

En `http://localhost:5173` (`localhost`, **no** `127.0.0.1`):

1. **Integridad (§3.4):** el conteo de `items` y `productos_carta` es idéntico al de antes
2. Creas "Papas fritas" en Porciones, carta Noche, S/ 5.00
3. En el salón aparece **un tercer grupo**, "Porciones", con las papas dentro
4. **La prueba que importa:** pides un plato **y** una porción, mandas a cocina.
   **Los dos salen en la tarjeta de la tele.** La bebida que pidas en la misma mesa **no**
5. La mesa queda en `EN_COCINA`. Entregas el plato pero **no** la porción: la mesa
   **sigue** en `EN_COCINA` y el aviso de olvido cuenta la porción. Este es el que se rompe
   si te olvidaste de uno de los cinco lugares
6. Cobras la mesa: el total incluye plato, porción y bebida
7. **Categoría nueva sin tocar código:** creas "Postres" con `va_a_cocina = 0`, le pones
   un producto, lo pides. Aparece en el salón y en la cuenta, **y NO en la tele**.
   Después la cambias a `va_a_cocina = 1` y un producto **nuevo** sí sale en la tele
8. **Lo congelado:** el postre pedido cuando la categoría no iba a cocina **no aparece**
   en la tele aunque cambies la categoría. Si aparece, hay un JOIN donde no debe (§4)
9. Borrar una categoría con productos → rechazada con el conteo. Sin productos → se borra
10. Las tres iniciales **no se pueden borrar**
11. La subida de foto **sigue ofreciéndose solo en Platos**. Ni en Porciones ni en
    Bebidas ni en categorías nuevas
12. `/ventas` muestra las tres categorías y el Excel también. **Un total viejo no cambió**
13. **Regresión:** agotado temporal sigue funcionando en las tres categorías; `/`,
    `/mesa/N`, `/cocina`, `/carta`, `/ventas` y las tres de `/gastos` funcionan igual

Al terminar: servidor detenido y base local como la encontraste — **11 mesas, los
productos de carta originales, 3 categorías, 10 productos de gasto, 0 sesiones, 0
comandas, 0 items, 0 historial.**

---

## 8. Lo que NO debes hacer

- **NO dejes ningún `tipo = 'PLATO'` en la lógica.** Son cinco lugares (§1). Búscalos
  todos con una búsqueda de texto antes de terminar.
- **NO uses un JOIN** para saber si un item va a cocina. Va congelado (§4).
- **NO toques `carta_id`.** Es otro eje (§2).
- **NO borres productos** al borrar una categoría.
- **NO agregues pasos** al flujo del mesero. Siguen siendo tres toques.
- **NO expongas precios ni totales** en nada que toque la cocina.
- **NO uses sintaxis por encima de ES2018.** La tele se queda en blanco, sin aviso.
- **NO despliegues a producción.** El dueño decide cuándo publicar.
- **NO ejecutes comandos interactivos** (`wrangler login`): cuelgan. Usa `$env:CI = "true"`.

---

## 9. Al terminar

Crea **`docs/estado/ESTADO-CATEGORIAS.md`** en español simple, para el dueño:

- qué es una categoría y en qué se diferencia de la carta (turno)
- cómo crear una nueva y qué significa la casilla **"va a la cocina"**
- que cambiar esa casilla **solo afecta a lo que se pida después**
- que una categoría con productos no se puede borrar, y por qué
- que **solo los Platos llevan foto**: las porciones salen en la tele como texto

Actualiza `docs/BRIEFING-PARA-OTRO-AGENTE.md` ,
`docs/CONTRATO.md` y `docs/COMO-SE-USA.md`.

Sé honesto. Si algo quedó a medias o no lo pudiste probar, **dilo explícitamente**. En
esta tarea en particular: si no pudiste comprobar la integridad de los datos después de
reconstruir `items`, **dilo con todas sus letras**, porque ahí viven las ventas del
restaurante.
