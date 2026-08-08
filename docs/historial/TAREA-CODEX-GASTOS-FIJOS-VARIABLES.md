> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — Ranking por dinero + gastos fijos y variables

**Antes de empezar lee `docs/BRIEFING-PARA-OTRO-AGENTE.md`.**
Tarea corta sobre el módulo de egresos que acabas de construir. **No toques nada más.**

---

## 1. El ranking está ordenado por cantidad y debe ir por dinero

Hoy pasa esto, y esconde justo lo que importa:

```
Arroz         x10    S/35.00
Servilletas   x5     S/10.00
Pollo         x3     S/45.50
Aceite        x2     S/25.00
Gas           x1     S/60.00   ← el mayor gasto, al fondo de la lista
```

Comprar 10 kilos de arroz no es "más gasto" que un balón de gas que cuesta el doble.

**Ordena el ranking por `total_centavos` de mayor a menor.** Cambia también el
encabezado a algo que diga lo que es: *"En qué se va la plata"* o similar, no
"más comprados".

Aplica el mismo orden en la hoja de Ranking del Excel.

---

## 2. Etiqueta de tipo de gasto: FIJO o VARIABLE

El dueño quiere saber qué parte de su gasto es fijo. Es el dato que le dice cuánto
tiene que vender para no perder plata.

### Migración `migrations/0005_tipo_gasto.sql`

Agrega a **`productos_gasto`**:

```
tipo_gasto TEXT NOT NULL DEFAULT 'VARIABLE'   -- 'FIJO' | 'VARIABLE'
```

Agrega a **`gastos`** la misma columna. **Esto es lo importante de la tarea** — ver
punto 3.

### Valores iniciales de los diez productos sembrados

| Producto | Tipo | Por qué |
|---|---|---|
| 🔥 Gas | **FIJO** | Se compra por balón, en ritmo parejo |
| 🫒 Aceite | VARIABLE | |
| 🐟 Atún | VARIABLE | |
| 🍗 Pollo | VARIABLE | |
| 🥩 Carne | VARIABLE | |
| 🥬 Verduras | VARIABLE | |
| 🍚 Arroz | VARIABLE | |
| 🥤 Gaseosas | VARIABLE | |
| 🧂 Condimentos | VARIABLE | |
| ➕ Otros | VARIABLE | Es el valor por defecto |

Todos son **editables** desde `/gastos/productos`, así que si el dueño no está de
acuerdo con alguno lo cambia en un toque. No es una clasificación cerrada.

---

## 3. LA TRAMPA DE ESTA TAREA — léela dos veces

**`tipo_gasto` se COPIA al registro del gasto en el momento de guardarlo**, exactamente
igual que ya se copian `nombre`, `categoria` y `unidad`.

**Está prohibido** que el panel deduzca el tipo haciendo un JOIN con `productos_gasto`.

Motivo: si el dueño reclasifica el gas de FIJO a VARIABLE en marzo, **los gastos de
enero y febrero tienen que seguir contando como FIJO**. Con un JOIN, un solo cambio le
reescribiría el histórico entero y sus números pasados dejarían de cuadrar.

Es la misma regla que ya cumple el precio en `items` y el nombre en `gastos`. Respétala.

Los gastos que ya existen sin la columna: dales `VARIABLE` en la migración, o el valor
del producto al que apuntan si lo puedes resolver. Documenta cuál elegiste.

---

## 4. Dónde se muestra

**En `/gastos/productos`** (administración)
Un selector de dos opciones: **Fijo** / **Variable**. Al crear y al editar.
Y la etiqueta visible en la lista de productos.

**En `/gastos/panel`**
- Una **etiqueta** en cada fila de la tabla de gastos
- Un **indicador nuevo**, bien visible: total fijo, total variable, y el **porcentaje**
  de cada uno sobre el total. Ejemplo: *"Fijos S/60.00 (34%) · Variables S/115.50 (66%)"*
- Colores distintos para las dos etiquetas, usando las variables de
  `src/lib/estilos/tokens.css`. Nada de colores inventados.

**En `/gastos`** (pantalla del trabajador)
**NADA.** Al trabajador no le importa y solo le agregaría texto a una pantalla que
tiene que ser de tres toques. Ni etiqueta, ni selector, ni nada.

**En el Excel**
Una columna más en la hoja de gastos, y el desglose fijo/variable en la hoja de
totales.

---

## 5. Opcional, solo si el tiempo alcanza

Un filtro en el panel para ver solo fijos o solo variables. Si lo haces, que sea con
la misma mecánica de los filtros que ya existen, aplicado en el servidor.

---

## 6. Cómo verificar

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
cd "C:\dev\nexo-restaurant"
npm run base:local
npm run revisar     # 0 errores
npm run build       # exit 0
npm run dev
```

En `http://localhost:5173` (`localhost`, **no** `127.0.0.1`):

1. El ranking sale **ordenado por dinero**: el gasto más caro arriba
2. Los diez productos traen su tipo, con el gas en **FIJO**
3. Registras un gasto de gas y otro de pollo → el indicador muestra el desglose
   fijo/variable con porcentajes que **suman 100%**
4. **La prueba que importa:** registra un gasto de gas (FIJO). Después cambia el gas a
   VARIABLE en `/gastos/productos`. **El gasto ya registrado tiene que seguir contando
   como FIJO.** Si el desglose del panel se movió, está mal y hay un JOIN donde no debe
   haberlo
5. El Excel trae la columna y el desglose
6. La pantalla del trabajador **no cambió en nada**
7. **Regresión:** `/`, `/cocina`, `/carta`, `/ventas` y el registro de gastos siguen
   funcionando igual

Al terminar: detén el servidor y deja la base local como la encontraste —
11 mesas, 0 ventas, 0 gastos, 39 productos de carta, 10 productos de gasto.

---

## 7. Lo que NO debes hacer

- **NO despliegues a producción.** El restaurante está usando el sistema en vivo.
- **NO toques** el módulo de ventas, la cocina, la carta ni el flujo del mesero.
- **NO agregues** el tipo de gasto a la pantalla del trabajador.
- **NO uses un JOIN** para deducir el tipo de un gasto ya registrado.
- **NO ejecutes comandos interactivos** (`wrangler login`): cuelgan. Usa `$env:CI = "true"`.

---

## 8. Al terminar

Actualiza `docs/estado/ESTADO-EGRESOS.md` con lo nuevo, en español simple: qué significa fijo
y variable, para qué le sirve al dueño, y cómo reclasificar un producto.

Sé honesto: si algo quedó a medias, dilo.
