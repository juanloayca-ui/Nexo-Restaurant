> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — Marcar "se acabó" sin salir de la pantalla de pedidos

**Antes de empezar lee `docs/BRIEFING-PARA-OTRO-AGENTE.md` y `docs/estado/ESTADO-AGOTADO.md`.**
Completa la mitad que falta del agotado temporal. **No toques nada más.**

> **ORDEN DE EJECUCIÓN:** esta tarea va **DESPUÉS** de
> `docs/historial/TAREA-CODEX-CATEGORIAS.md`, nunca en paralelo. Las dos tocan la lista de la
> carta en la pantalla de mesa; si corren a la vez se pisan. Si las categorías todavía
> no están hechas, detente y avisa.

---

## 0. ALCANCE — el backend YA ESTÁ

Casi todo existe. Esta tarea es **de interfaz**.

| Ya existe — **NO lo rehagas** | Qué falta |
|---|---|
| `POST /api/productos/[codigo]/agotado` | Llamarlo desde la pantalla del mesero |
| `DELETE /api/productos/[codigo]/agotado` | Igual, para "Ya llegó" |
| Restauración automática a las 3 h, calculada | Nada |
| `HORAS_AGOTADO` en `constantes.ts` | Nada |
| Historial en `historial_disponibilidad` | Nada |
| Botones "Se acabó" / "Ya llegó" en `/carta` | Se quedan igual |
| El servidor rechaza pedir un producto agotado | Se queda igual |

**No crees endpoints nuevos.** Los dos que hacen falta ya funcionan y están verificados
contra producción.

---

## 1. El problema

Cuando se acaba un plato en pleno servicio, el mesero tiene que **salir de la pantalla de
pedidos**, entrar a "Editar carta", buscar el producto y marcarlo. Con la mesa esperando.

En la práctica eso significa que no lo va a hacer, y va a seguir ofreciendo un plato que
no existe.

**Objetivo:** marcarlo desde donde ya está, sin salir de la pantalla.

---

## 2. CAMBIO DE COMPORTAMIENTO — el producto agotado ahora SE VE

Hoy un producto agotado **desaparece** de la carta del mesero: se filtra en
`GET /api/carta`.

**Eso cambia.** El producto agotado ahora **se muestra, tachado y sin poder tocarse.**

Por qué, y es la razón operativa que manda:

- Si el plato desaparece, el mesero no sabe si se acabó, si lo borraron o si se equivocó
  de carta. Se va a preguntar y a perder tiempo
- El cliente pregunta por el cuy: el mesero necesita **verlo** para decirle "se acabó",
  no buscarlo sin encontrarlo
- Y es lo que pide el PRD: *"Debe mostrarse visualmente como agotado"* y *"No debe poder
  seleccionarse"*

Es decir: `GET /api/carta` **deja de filtrarlos** y pasa a marcarlos.

**Lo que NO cambia:** el servidor sigue rechazando agregarlos en
`POST /api/mesa/[numero]/items`. Esa es la defensa de verdad y se queda tal cual. Que la
pantalla no deje tocarlo es comodidad; que el servidor lo rechace es la garantía.

---

## 3. Cómo se marca: MANTENER PRESIONADO

Un botón "Agotado" visible en cada renglón de la carta **está prohibido**. El renglón
entero es el botón de pedir: poner otro al lado hace que un mesero apurado, con el pulgar,
marque como agotado el plato que quería pedir. Y eso se lo borra a todos, en pleno
servicio.

**Mantener presionado** no se dispara por accidente.

### Cómo debe comportarse

- Se dispara a los **600 ms** aproximadamente
- **Se cancela** si el dedo se mueve (el mesero está desplazando la lista, no presionando)
- Al dispararse, una **vibración corta** si el aparato la soporta
  (`navigator.vibrate?.(30)`), envuelta para que no reviente donde no existe
- Funciona con dedo **y** con mouse, para poder probarlo en la computadora

### Las trampas del navegador móvil

Mantener presionado en Android abre el **menú del navegador** (copiar, buscar,
compartir) y selecciona texto. Hay que apagar las dos cosas en ese elemento:

- `contextmenu` con `preventDefault`
- `user-select: none` y `-webkit-touch-callout: none` en el renglón

Si no lo haces, al mesero le sale el menú de Chrome encima de la carta.

### Es invisible: hay que avisar

Nadie adivina que se puede mantener presionado. Arriba de la lista, **una línea
discreta**:

> *Mantén presionado un producto para marcarlo como agotado.*

Discreta de verdad — texto chico y apagado, no un cartel. Ocupa una línea y no compite
con la carta.

---

## 4. Confirmar, no deshacer

Al dispararse, sale una hoja de confirmación con **el nombre del producto**:

```
¿Se acabó el Cuy frito con papa?
Vuelve solo a las 6:30 p. m.

        [ Sí, se acabó ]   [ Cancelar ]
```

Dos razones para confirmar en vez de marcar directo:

1. El nombre en la pantalla evita marcar el plato equivocado
2. Decirle que **vuelve solo** le quita el miedo a apagar algo para siempre

**Confirmar, no una ventana de deshacer.** El cambio se propaga a todos los aparatos en
segundos: para cuando el mesero se dé cuenta del error, la cocina y los otros meseros ya
lo perdieron de la carta. Es más barato prevenir.

La hora que se muestra sale de **hora de Lima**, nunca del reloj del celular.

---

## 5. Cómo se ve un producto agotado

En la lista de la carta:

- Nombre **tachado** o claramente apagado
- Una etiqueta corta: **"Se acabó"**
- El renglón **no se puede tocar** para pedir: `disabled`, y `aria-disabled` para quien
  usa lector de pantalla
- Usa las variables de `src/lib/estilos/tokens.css`. **Nada de colores inventados**

Manteniéndolo presionado otra vez, ofrece **devolverlo**:

```
¿Ya llegó el Cuy frito con papa?

        [ Sí, ya llegó ]   [ Cancelar ]
```

Eso llama al `DELETE` que ya existe. Cierra el ciclo sin salir de la pantalla: llegó más
insumo y el mesero lo repone al toque.

---

## 6. LA TRAMPA TÉCNICA — que lo vean los demás celulares

El PRD pide que **se sincronice con todos los dispositivos**. Ahí está el trabajo real de
esta tarea.

La pantalla de mesa ya sondea al servidor, **pero revisa si la carta viene en ese sondeo o
si se carga una sola vez al abrir la página.** Si es lo segundo, el mesero A marca el cuy
como agotado y el mesero B lo sigue viendo disponible hasta que recargue — que es
exactamente el problema que esta tarea viene a resolver.

Que la carta llegue en el mismo sondeo que ya existe, o se refresque con él.

**No agregues un sondeo nuevo.** Y **cero `setInterval`**: cadenas de `setTimeout`, como
todo el resto del sistema.

---

## 7. Lo que NO cambia

- **El flujo sigue siendo de tres toques:** mesa → producto → enviar. Mantener presionado
  es un atajo aparte y no se cruza con eso
- **La tele no cambia.** La cocina no se entera de esto: los platos ya pedidos siguen su
  curso normal aunque el producto se marque agotado después
- Los botones de `/carta` se quedan igual. El dueño sigue teniendo su pantalla
- El agotado sigue durando `HORAS_AGOTADO` y restaurándose calculado, sin procesos

---

## 8. Cómo verificar

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
$env:CI = "true"
cd "C:\dev\nexo-restaurant"
npm run revisar     # 0 errores, 0 advertencias
npm run build       # exit 0
npm run dev
```

En `http://localhost:5173` (`localhost`, **no** `127.0.0.1`), con la ventana en **390×844**
que es un celular de verdad:

1. Mantienes presionado un producto → sale la confirmación con **su nombre** y la hora de
   regreso
2. **Cancelas** → no pasó nada, el producto sigue disponible
3. Confirmas → queda tachado con "Se acabó", **en la misma pantalla**, sin recargar
4. Tocarlo **no lo agrega** al pedido
5. Intentas agregarlo por API directa → **el servidor lo rechaza** igual
6. **La prueba que importa — dos aparatos.** Abre `/mesa/3` en dos pestañas. Marcas el
   producto en la primera. **En la segunda tiene que aparecer tachado solo**, sin
   recargar, dentro de un sondeo. Si hay que recargar, el §6 no está resuelto
7. Mantienes presionado el agotado → ofrece "Ya llegó" → vuelve a disponible en las dos
   pestañas
8. **Desplazar la lista NO marca nada.** Apoya el dedo, desliza, suelta: no debe pasar
   nada
9. **No sale el menú del navegador** ni se selecciona texto al mantener presionado
10. En `/carta` los botones del dueño siguen funcionando, y el historial registra lo que
    se marcó desde el celular
11. **Regresión:** pides un plato, lo mandas a cocina, y **recién ahí** lo marcas agotado.
    El plato **sigue en la tele**, se entrega y se cobra normal
12. **Regresión general:** el flujo de tres toques no cambió; `/`, `/cocina`, `/carta`,
    `/ventas` y las tres de `/gastos` funcionan igual

Al terminar: servidor detenido y base local como la encontraste — 11 mesas, los productos
originales, 0 agotados, 0 historial, 0 sesiones, 0 comandas, 0 items.

---

## 9. Lo que NO debes hacer

- **NO crees endpoints nuevos.** Los dos que hacen falta ya existen (§0).
- **NO pongas un botón "Agotado" visible** en cada renglón. Mantener presionado (§3).
- **NO uses una ventana de deshacer.** Confirmación (§4).
- **NO agregues un sondeo nuevo** ni `setInterval`. Usa el que ya existe (§6).
- **NO toques la vista de cocina** ni los platos ya pedidos.
- **NO agregues pasos** al flujo de tres toques.
- **NO uses sintaxis por encima de ES2018.**
- **NO despliegues a producción.** El dueño decide cuándo publicar.
- **NO ejecutes comandos interactivos** (`wrangler login`): cuelgan. Usa `$env:CI = "true"`.

---

## 10. Al terminar

Actualiza **`docs/estado/ESTADO-AGOTADO.md`** con lo nuevo, en español simple:

- que ahora se marca manteniendo presionado el producto, sin salir de la pantalla
- que el producto agotado **se ve tachado** en vez de desaparecer, y por qué
- que manteniéndolo presionado otra vez vuelve a estar disponible
- que lo que marca un mesero lo ven todos los demás en segundos

Actualiza también `docs/COMO-SE-USA.md`: esto lo van a usar los meseros todos los días y
tiene que estar explicado con sus palabras.

Sé honesto. Si algo quedó a medias o no lo pudiste probar —sobre todo la prueba 6, la de
las dos pestañas— **dilo explícitamente** en vez de afirmar que funciona.
