> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — Módulo de egresos (gastos)

**Antes de empezar lee `docs/BRIEFING-PARA-OTRO-AGENTE.md` y `docs/CONTRATO.md`.**
Este documento asume que ya conoces las convenciones del proyecto.

---

## 1. Qué es y qué NO es

Un módulo para registrar los gastos diarios del restaurante: el aceite, el gas, las
verduras, el pollo. Hoy se anotan a mano y se pierden.

**Dos pantallas nuevas, en la misma aplicación:**

```
/gastos         → la usa el TRABAJADOR desde su celular
/gastos/panel   → la usa el DUEÑO para ver y analizar
```

### Es un módulo independiente, NO una aplicación aparte

Tablas propias, rutas propias, consultas propias. **Cero cruce con el dashboard de
ingresos (`/ventas`)** — no compartas consultas, ni componentes de estadísticas, ni
tablas. Debe poderse borrar entero sin tocar nada más.

Pero **vive en el mismo proyecto y el mismo despliegue**, porque en el futuro el dueño
quiere un panel ejecutivo que compare ingresos contra egresos, y eso solo es barato si
comparten base de datos.

### Decisiones del cliente — respétalas, ya se discutieron

| Tema | Decisión |
|---|---|
| **Fotos de comprobante** | **NO se implementan.** Ya se evaluó y el cliente las descartó. No actives R2 ni ningún almacén. Puede volver en otra versión |
| **Contraseñas** | Ninguna, igual que el resto del sistema |
| **Trabajo sin internet** | Fuera de alcance. Si falla el envío, muestra el error y **conserva lo que el trabajador escribió** para que reintente. No implementes cola local |
| **Imágenes de productos** | **Emojis**, no fotos. Se reconocen igual de rápido y funcionan desde el día uno |

---

## 2. El usuario real (esto manda sobre el diseño)

El trabajador está **en el mercado, apurado, con una bolsa en la mano**. Y algunos
**no leen ni escriben bien**.

Por eso:

- **Registrar un gasto en menos de 15 segundos.**
- Botones enormes. Objetivos táctiles de 56 px como mínimo aquí (más que los 48 px del
  resto de la app: esta gente tiene menos práctica y las manos ocupadas).
- **Lo mínimo de texto posible.** Emoji grande + una palabra.
- Los números se escriben con **teclado numérico grande** (`inputmode="decimal"`).
  Nada de teclado de texto para cantidades ni montos.

---

## 3. Identificación del trabajador — sin contraseñas

Al abrir `/gastos` por primera vez en un celular:

1. Pantalla **"¿Quién eres?"** con los nombres ya registrados, en tarjetas grandes.
   Un toque y listo.
2. Un botón **"Soy nuevo"** abre un campo para escribir el nombre **una sola vez**.
3. Se guarda en el celular (`localStorage`). **Nunca más se le vuelve a preguntar.**
4. El nombre queda visible arriba con un botón discreto para cambiarlo (celulares
   prestados).

**La lista se arma sola** con los nombres que ya se usaron. El dueño no siembra nada.

> Es declaración voluntaria, no autenticación. Cualquiera puede tocar el nombre de otro.
> Sirve para organizar, no para auditar. No construyas nada encima de esto que asuma
> que la identidad es confiable.

---

## 4. El flujo — TRES pasos, no cinco

```
Elegir producto  →  Cantidad  →  Monto pagado  →  Enviar
```

**La unidad NO se elige.** Cada producto ya trae la suya (aceite→litros, pollo→kg,
gas→balón). Se muestra al lado de la cantidad, pero no es un paso.

Debe poderse cambiar si hace falta, pero escondido un nivel más abajo — el caso normal
no lo toca.

**Observación:** campo opcional, escondido tras un botón "Agregar nota". No estorba.

### Productos iniciales (siémbralos en la base)

| Emoji | Producto | Categoría | Unidad por defecto |
|---|---|---|---|
| 🫒 | Aceite | Insumos | Litros |
| 🐟 | Atún | Insumos | Unidad |
| 🍗 | Pollo | Carnes | Kg |
| 🥩 | Carne | Carnes | Kg |
| 🥬 | Verduras | Verduras | Kg |
| 🍚 | Arroz | Insumos | Kg |
| 🥤 | Gaseosas | Bebidas | Unidad |
| 🔥 | Gas | Servicios | Balón |
| 🧂 | Condimentos | Insumos | Unidad |
| ➕ | Otros | Otros | Unidad |

**"Otros"** abre un campo de texto libre para el nombre del gasto. Es la válvula de
escape: sin ella, el día que compren algo que no está en la lista se quedan trabados.
El gasto se registra igual, con `codigo_producto` en NULL y el nombre que escribieron.

### La lista de productos SE ADMINISTRA DESDE LA APP

Esos diez son solo la siembra inicial. **Tiene que poderse ampliar sin desplegar** — es
exactamente el problema que ya se sufrió con la carta: a los pocos días compraron algo
que no estaba en la lista y no había forma de agregarlo.

**Pantalla `/gastos/productos`**, enlazada desde el panel:

- Ver todos los productos con su emoji
- **Agregar** uno nuevo: nombre, emoji, categoría, unidad por defecto
- **Editar** nombre, emoji, categoría o unidad
- **Activar / desactivar** — un producto desactivado desaparece de la pantalla del
  trabajador pero **no se borra**, y los gastos viejos que lo usaron siguen intactos
- Borrar

Copia el patrón que ya existe en `/carta` (`src/routes/carta/+page.svelte` y
`src/routes/api/productos/`): mismas convenciones, mismo estilo, mismos códigos de error.

**El emoji se elige de una lista corta de opciones**, no se escribe. Un campo de texto
para emojis es una trampa: nadie sabe teclearlos y se pega cualquier cosa.

**Sugerencias desde "Otros"** *(si el tiempo alcanza, no es obligatorio)*: en esa misma
pantalla, mostrar los nombres escritos en "Otros" durante los últimos días con un botón
para convertirlos en producto de un toque. Así la lista se arma sola con lo que de
verdad compran.

### Reglas al editar — las mismas que en la carta

- Los gastos ya registrados **copian el nombre, la categoría y la unidad** al momento
  de guardarse. Cambiar un producto **no debe alterar ningún gasto pasado**.
- El `codigo` es la clave estable: **no cambia al renombrar**.
- Borrar un producto **no puede romper** los gastos viejos que lo usaron.

---

## 5. Modelo de datos

Migración nueva: `migrations/0004_egresos.sql`. **No toques las tablas existentes.**

### `productos_gasto`

`codigo` (clave estable) · `nombre` · `emoji` · `categoria` · `unidad` · `activo` ·
`orden` · `creado_en` · `actualizado_en`

### `gastos`

| Columna | Notas |
|---|---|
| `id` | |
| `codigo_producto` | Referencia al producto, o NULL si fue "Otros" |
| `nombre` | **Copiado al registrar**, igual que hace `items`. Si el producto se renombra después, el gasto viejo conserva su nombre |
| `categoria` | Copiada igual |
| `cantidad` | `REAL` — puede ser 1.5 kg |
| `unidad` | Copiada del producto al registrar |
| `monto_centavos` | **INTEGER, siempre.** El dinero jamás en flotante |
| `trabajador` | Texto, autodeclarado |
| `observacion` | Texto opcional |
| `creado_en` | epoch ms UTC |
| `fecha_local`, `hora_local` | Lima, al registrar |
| `jornada_local` | **Misma regla que las ventas: corte a las 06:00** |

**`jornada_local` es importante:** hace que los gastos se agrupen igual que los
ingresos. Sin eso, el futuro panel ejecutivo compararía días distintos.

Índices sobre `gastos(jornada_local)` y `gastos(codigo_producto)`.

### Preparado para el futuro, sin construirlo

El cliente quiere después: inventario, descuento de stock, proveedores, alertas.
**No implementes nada de eso.** Solo evita cerrar puertas: que `productos_gasto` sea una
tabla de verdad (no una constante en código) y que `gastos` guarde cantidad y unidad
por separado, no un texto suelto. Con eso alcanza.

---

## 6. Evitar registros duplicados

El trabajador va a tocar "Enviar" dos veces — con mal internet siempre pasa.

- Bloquea el botón desde antes del primer `await` (el patrón `ocupado` ya existe en
  `src/routes/mesa/[numero]/+page.svelte`, cópialo).
- Y en el servidor: rechaza un gasto idéntico (mismo producto, monto, trabajador)
  llegado en los últimos 30 segundos, respondiendo el registro ya creado en vez de
  crear otro.

Los dos, no uno.

---

## 7. El panel: `/gastos/panel`

Mismo estilo visual que `/ventas`, pero **sin compartir su código de consultas**.

### Arriba
Fecha · hora en tiempo real (**del servidor**, como en `/cocina`) · total gastado ·
cantidad de gastos · promedio por gasto.

### Tabla cronológica, lo más reciente arriba
`Hora · Producto · Categoría · Cantidad · Unidad · Monto · Trabajador`
Al tocar una fila se abre el detalle completo con la observación.

### Indicadores
Total gastado · por categoría · por trabajador · cantidad de compras · promedio.

### Gráficas
Gastos por hora · por categoría · distribución porcentual · evolución del día.

**SVG a mano, sin librería de charts** — igual que en `/ventas`. Usa las variables de
`src/lib/estilos/tokens.css`.

### Ranking
Productos más comprados: `Producto · Cantidad · Dinero invertido`, de mayor a menor.

### Filtros
Hoy · fecha específica · rango de fechas. **Aplicados en el servidor**, no trayendo
todo y filtrando en el navegador.

*(Filtro por trabajador: el cliente dijo que no es prioritario. No lo hagas.)*

### Actualización
Polling cada **30 segundos** con `src/lib/cliente/sondeo.ts`. Cero `setInterval`.

---

## 8. Exportar a Excel

Botón **"Exportar reporte"**, manual, con los mismos filtros.
`.xlsx` con hojas: Resumen · Gastos · Ranking · Totales · Estadísticas.

**Copia exactamente el patrón de `src/lib/cliente/exportarVentas.ts`:** import dinámico
(`await import('xlsx')`) dentro del manejador del botón. La librería pesa 400 KB y
**no debe entrar en ningún bundle** que descarguen la tele ni los meseros.

Verifica que sigue siendo así al terminar (mira qué trozos del build la referencian).

---

## 9. Cómo verificar

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
cd "C:\dev\nexo-restaurant"
npm run base:local
npm run revisar     # 0 errores
npm run build       # exit 0
npm run dev
```

Abre `http://localhost:5173/gastos` (`localhost`, **no** `127.0.0.1`) y comprueba:

1. **Cronometra el registro de un gasto.** Si pasa de 15 segundos, el diseño está mal.
2. La primera vez pide el nombre; **la segunda vez ya no**
3. Un trabajador nuevo se agrega solo a la lista
4. "Otros" permite escribir un nombre libre y el gasto se registra igual
5. La unidad viene puesta sola según el producto
6. Doble toque en "Enviar" **no crea dos gastos**
7. El gasto aparece en `/gastos/panel` **sin recargar** (dentro de 30 s)
8. Suma a mano 3 gastos y compara con el total del panel
9. Filtros por fecha y rango
10. El `.xlsx` se descarga — **ábrelo** y verifica que las hojas tengan datos
11. **El bundle de `xlsx` no lo carga ninguna ruta** salvo bajo demanda

**Administración de productos** — pruébalo con datos, no de vista:

12. Agregas un producto nuevo y **aparece en la pantalla del trabajador**
13. Registras un gasto con él, luego **le cambias el nombre y el precio no existe aquí,
    pero el gasto viejo conserva el nombre original**
14. Lo **desactivas** → desaparece de la pantalla del trabajador, pero el gasto viejo
    se sigue viendo bien en el panel
15. Lo **borras** → los gastos viejos que lo usaron **siguen intactos**

**Regresión** — nada de lo que ya funciona puede romperse:

16. `/`, `/cocina`, `/carta` y `/ventas` siguen igual
17. Toma un pedido completo de mesero, envíalo a cocina y cóbralo: debe funcionar
    exactamente como antes

Al terminar: detén el servidor y borra los gastos de prueba.

---

## 10. Lo que NO debes hacer

- **NO despliegues a producción.** El restaurante está usando el sistema en vivo.
- **NO toques `/ventas`**, ni sus consultas, ni sus componentes.
- **NO toques** el flujo del mesero ni la vista de cocina.
- **NO implementes fotos de comprobante.** Descartado por el cliente.
- **NO implementes inventario, proveedores ni alertas.** Solo deja la puerta abierta.
- **NO agregues contraseñas.**
- **NO ejecutes comandos interactivos** (`wrangler login`): cuelgan. Usa `$env:CI = "true"`.

---

## 11. Al terminar

Escribe `docs/estado/ESTADO-EGRESOS.md` en español simple — **el dueño no programa** — con qué
quedó hecho, qué falta, cómo abrirlo y qué debe revisar él.

Sé honesto: si algo quedó a medias o no lo pudiste probar, dilo en vez de afirmar que
funciona.
