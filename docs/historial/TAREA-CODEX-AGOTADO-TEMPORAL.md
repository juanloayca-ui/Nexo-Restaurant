> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — "Se acabó" con restauración automática

**Antes de empezar lee `docs/BRIEFING-PARA-OTRO-AGENTE.md`.**
Una sola función: marcar un plato como agotado y que vuelva solo a las 3 horas.
**No toques nada más.**

---

## 0. ALCANCE — qué ya existe y qué se agrega

| Ya existe — **NO lo rehagas** | Qué se le agrega |
|---|---|
| `productos_carta` con su columna `activo` | Dos columnas nuevas, **sin tocar `activo`** |
| Botón **Disponible / No disponible** en `/carta` | Se queda **igual**. Es otra cosa |
| El servidor rechaza pedir un producto inactivo | Se le suma el rechazo por agotado |
| `GET /api/carta` excluye los inactivos | Se le suma excluir los agotados |

Lo nuevo es un botón **"Se acabó"** aparte, que caduca solo.

---

## 1. El problema

Cuando se acaba un plato en plena atención, hoy hay que entrar a `/carta` y ponerlo
**No disponible**. Ese estado es indefinido: si nadie se acuerda de volver a prenderlo,
el plato sigue apagado al día siguiente, o la semana siguiente. Y como el sistema no
tiene contraseñas ni dueño de turno, olvidarse es lo más probable.

**Objetivo:** que marcar "se acabó" sea desechable. Se marca y se olvida; a las 3 horas
el plato vuelve solo.

---

## 2. LA DECISIÓN DE DISEÑO — léela antes de escribir una línea

**La restauración NO se ejecuta. Se calcula.**

No hay tarea programada, no hay temporizador, no hay proceso que despierte a las 4:30.
**Cloudflare Pages no tiene tareas programadas** — los cron triggers son de Workers, no
de Pages. Y aunque los tuviera, no haría falta.

Se guarda **hasta cuándo** está agotado. En cada consulta, el servidor compara ese
instante con el `ahora` de la petición:

```
disponible = activo = 1  Y  (agotado_hasta ES NULL  O  agotado_hasta <= ahora)
```

Por qué esto es mejor que un proceso programado:

- No hay nada que pueda fallar, colgarse o dejar de correr
- **No puede desincronizarse entre aparatos**, porque no hay estado que sincronizar: el
  celular del mesero, la tele y la pantalla de carta preguntan al mismo servidor
- A las 4:30 el plato **está** disponible, lo mire alguien o no. No hay ventana en la que
  el dato esté mal
- Es el mismo patrón que el CONTRATO ya usa para los estados de mesa: `EN_COCINA` y
  `COMIENDO` se **deducen** de los platos, no son campos mutables "que puedan
  desincronizarse"

**Está prohibido** agregar `setInterval`, tareas programadas, o un endpoint que "barra"
productos vencidos. Si te ves escribiendo un barrido, te saliste del diseño.

### Aritmética, sin zonas horarias

`agotado_hasta = ahora + DURACION`, en **epoch milisegundos UTC**. Puro número.

**No uses `Intl.DateTimeFormat` ni nada de `src/lib/turno.ts` para calcular el
vencimiento.** La zona horaria solo hace falta para *mostrarle la hora al usuario*, no
para restar instantes.

Usa el **`ahora` único de la petición** (§6 del briefing). Nada de relojes en variables
de módulo.

---

## 3. "Agotado" y "No disponible" son DOS COSAS DISTINTAS

**No reutilices `activo`.** Si le pegas la caducidad a esa columna, se pierde la
capacidad de apagar un producto por tiempo indefinido, y un plato que el dueño quitó de
la carta por un mes reaparecería solo a las tres horas.

| | Quién y cuándo | Cuánto dura |
|---|---|---|
| **No disponible** (`activo = 0`) | El dueño, administrando la carta | Hasta que lo prenda a mano |
| **Se acabó** (`agotado_hasta`) | En plena atención, se acabó el insumo | 3 horas, y vuelve solo |

Un producto se puede pedir **solo si cumple las dos**: activo y no agotado.

Un producto inactivo **no** debe poder marcarse como agotado: ya está apagado, no tiene
sentido y confunde la pantalla.

---

## 4. Migración `migrations/0007_agotado_temporal.sql`

A **`productos_carta`**, dos columnas nullable:

```sql
ALTER TABLE productos_carta ADD COLUMN agotado_desde INTEGER;
ALTER TABLE productos_carta ADD COLUMN agotado_hasta INTEGER;
```

Ambas en epoch milisegundos UTC. NULL en las dos = nunca se marcó agotado.

Y la tabla de historial, porque el estado **no se puede perder**:

```sql
CREATE TABLE historial_disponibilidad (
  id                          INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo_producto             TEXT NOT NULL,
  nombre                      TEXT NOT NULL,
  accion                      TEXT NOT NULL
                              CHECK (accion IN ('AGOTADO','RESTAURADO_A_MANO')),
  ocurrido_en                 INTEGER NOT NULL,
  restauracion_programada_en  INTEGER,
  fecha_local                 TEXT NOT NULL,
  hora_local                  TEXT NOT NULL,
  jornada_local               TEXT NOT NULL
);

CREATE INDEX ix_historial_disp_producto
  ON historial_disponibilidad(codigo_producto, ocurrido_en);
```

`nombre` va **congelado en la fila**, igual que ya lo hacen `items` y `gastos`: si mañana
se renombra o se borra el producto, el historial tiene que seguir siendo legible.

`fecha_local`, `hora_local` y `jornada_local` se sacan de `partesLima(ahora)`, misma
convención que el resto del sistema.

### El historial de la restauración automática

**La restauración automática NO escribe una fila.** No puede: no se ejecuta nada. Queda
registrada por adelantado en `restauracion_programada_en` de la fila de `AGOTADO`, que
dice exactamente a qué hora volvió.

Es completamente auditable —"se marcó a la 1:30 pm, volvió a las 4:30 pm"— y es el precio
correcto por no tener un proceso que pueda fallar. Déjalo explicado en el documento de
estado.

---

## 5. Configuración central

En **`src/lib/constantes.ts`**, junto a `CORTE_JORNADA_HORAS`:

```ts
/** Cuánto dura un "se acabó" antes de que el plato vuelva solo. */
export const HORAS_AGOTADO = 3;
```

Que **nadie** escriba `3` ni `10800000` en ningún otro archivo. Un solo lugar para
cambiarlo.

**Nota para el documento de estado, dísela al dueño:** el Turno Tarde dura siete horas y
media (11:30 a 18:59), así que 3 horas puede devolver un plato **dentro del mismo turno**
sin que haya llegado más insumo. Por eso el valor es configurable. Anótalo como algo a
revisar después de la primera semana de uso real.

---

## 6. Endpoints

Sobre de respuesta de siempre, SQL solo en `consultas.ts` (§6 del briefing).

### `POST /api/productos/[codigo]/agotado`

Marca el producto como agotado.

- Falla si el producto no existe o si `activo = 0`
- `agotado_desde = ahora`, `agotado_hasta = ahora + HORAS_AGOTADO * 3600 * 1000`
- Escribe una fila `AGOTADO` en el historial
- **Si ya estaba agotado, el contador se REINICIA** desde ahora — es lo que pide el
  dueño: se volvió a acabar, son 3 horas más desde esta acción. Escribe otra fila de
  historial

### `DELETE /api/productos/[codigo]/agotado`

Lo devuelve a disponible **antes** de tiempo, a mano. Llegó más insumo.

- Pone las dos columnas en NULL
- Escribe una fila `RESTAURADO_A_MANO`
- **Idempotente**: si no estaba agotado, responde `ok: true` igual

---

## 7. Dónde se aplica el filtro

Estos tres sitios ya rechazan o esconden los productos inactivos. Súmales la condición de
agotado, **en la misma consulta**, no con un filtro aparte en el cliente:

1. **`GET /api/carta`** — un plato agotado no aparece en la carta del mesero
2. **`POST /api/mesa/[numero]/items`** — el servidor rechaza agregarlo aunque el celular
   tenga la carta vieja en pantalla. **Este es el que de verdad importa**: es la única
   defensa real
3. **`/carta`** — sí se muestra, marcado, porque es la pantalla de administrar

### LO QUE NO SE TOCA — la trampa de esta tarea

**Un plato agotado NO desaparece de los pedidos que ya existen.**

Si se acabó el cuy y hay tres cuyes ya pedidos en cocina, esos tres siguen su curso
normal: se cocinan, se entregan, se cobran. La marca de agotado **solo condiciona
AGREGAR platos nuevos**, exactamente como ya funciona `sin_servicio` los sábados
(CONTRATO §3).

Está prohibido que esto toque `/api/cocina`, la vista de la tele, o el cobro de una mesa.
Si un plato ya pedido desaparece de la cocina, rompiste el servicio.

---

## 8. La pantalla

En **`/carta`**, en la lista y en el formulario de editar:

- Un botón **"Se acabó"** para los productos activos, separado y distinto del interruptor
  Disponible / No disponible, que se queda igual
- En un producto agotado, se ve **hasta qué hora**, en hora de Lima y en criollo:
  *"Se acabó · vuelve a las 4:30 p. m."*
- Un botón para **devolverlo ya**, sin esperar: *"Ya llegó"* o similar
- Una marca visible en la lista, con los colores de `src/lib/estilos/tokens.css`. **Nada
  de colores inventados**

La hora que se muestra sale de la zona horaria de Lima, nunca del reloj del aparato: la
tele y los celulares pueden tener la hora mal.

**En el celular del mesero (`/` y `/mesa/N`): NADA.** El plato agotado simplemente no
aparece en la carta. Ni etiqueta, ni aviso, ni contador. El flujo es de tres toques y no
se le agrega ruido.

**En la tele: NADA.** La cocina no se entera de esto.

---

## 9. Cómo verificar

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

1. Marcas un plato como "se acabó" en `/carta` → muestra la hora de regreso, +3 horas
2. Abres el salón: **ese plato ya no está en la carta**
3. Intentas agregarlo por API directa, saltándote la pantalla → **el servidor lo rechaza**
   con mensaje en español
4. **La prueba que importa — que vuelve solo.** No esperes tres horas: pon
   `agotado_hasta` en el pasado con un `UPDATE` directo a la base local y recarga.
   El plato tiene que estar disponible **sin que nadie haya tocado nada**
5. **Reinicio del contador:** marcas agotado, esperas un minuto, vuelves a marcar. La hora
   de regreso se corre. Quedan **dos** filas de historial
6. **Restaurar a mano:** "Ya llegó" lo devuelve al toque y deja fila `RESTAURADO_A_MANO`
7. **Idempotencia:** restaurar uno que no estaba agotado responde `ok` sin reventar
8. **Un producto inactivo NO se puede marcar como agotado**
9. **LA REGRESIÓN QUE NO PUEDE FALLAR:** pides 2 cuyes, los mandas a cocina, y **recién
   ahí** marcas el cuy como agotado.
   - los 2 cuyes **siguen en la tele**
   - se pueden entregar, editar, anular y cobrar normal
   - la mesa cierra bien y la venta queda completa
   Si los platos ya pedidos se ven afectados de cualquier forma, está mal
10. El historial conserva todas las filas. Renombra el producto después: el historial
    sigue mostrando el nombre viejo
11. **Regresión general:** `/`, `/mesa/N`, `/cocina`, `/carta`, `/ventas` y las tres de
    `/gastos` funcionan igual. Las fotos siguen apareciendo en la tele

Al terminar: servidor detenido y base local como la encontraste — **11 mesas, 39
productos de carta con las dos columnas nuevas en NULL, 10 productos de gasto, 0
sesiones, 0 comandas, 0 items, historial vacío.**

---

## 10. Lo que NO debes hacer

- **NO uses tareas programadas, cron, `setInterval` ni barridos.** La restauración se
  calcula. Si escribes un proceso que actualiza filas vencidas, te saliste del diseño.
- **NO reutilices la columna `activo`.** Son dos conceptos distintos (§3).
- **NO uses `Intl` ni `turno.ts`** para calcular el vencimiento. Es resta de números.
- **NO toques `/api/cocina`, la tele ni el cobro.** Los platos ya pedidos siguen su curso.
- **NO agregues nada al celular del mesero.** El plato agotado solo desaparece de la carta.
- **NO uses sintaxis por encima de ES2018.** La tele se queda en blanco, sin aviso.
- **NO despliegues a producción.** El dueño decide cuándo publicar.
- **NO ejecutes comandos interactivos** (`wrangler login`): cuelgan. Usa `$env:CI = "true"`.

---

## 11. Al terminar

Crea **`docs/estado/ESTADO-AGOTADO.md`** en español simple, para el dueño y no para un
programador:

- qué significa "se acabó" y en qué se diferencia de "no disponible"
- que vuelve solo a las 3 horas, sin que nadie haga nada
- que si se vuelve a acabar, el reloj arranca de nuevo
- **la advertencia del §5**: 3 horas puede devolver un plato dentro del mismo Turno Tarde,
  y dónde se cambia ese número
- que la restauración automática no deja fila propia en el historial, y por qué la hora
  programada ya lo deja registrado

Agrega la función en `docs/BRIEFING-PARA-OTRO-AGENTE.md` y en `docs/COMO-SE-USA.md`.

Sé honesto. Si algo quedó a medias o no lo pudiste probar, **dilo explícitamente** en vez
de afirmar que funciona. En este proyecto varios bugs graves solo aparecieron al abrir la
app de verdad, con el código compilando perfecto.
