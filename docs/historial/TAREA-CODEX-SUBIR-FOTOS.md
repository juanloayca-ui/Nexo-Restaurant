> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — Subir las fotos de los platos desde el celular

**Antes de empezar lee `docs/BRIEFING-PARA-OTRO-AGENTE.md`.**
Tarea de una sola pieza: que el dueño pueda ponerle foto a un plato desde su celular.
**No toques nada más.**

---

## 0. ALCANCE — esto NO se hace desde cero

Casi todo lo que necesita esta función **ya existe y funciona**. Léelo antes de
planificar nada, porque el error caro aquí es rehacer lo que ya está hecho:

| Ya existe — **NO lo rehagas** | Qué se le agrega |
|---|---|
| La tele muestra fotos en las tarjetas (`FotoPlato.svelte`) | Solo se le cambia **de dónde saca la imagen** |
| La pantalla `/carta` con su formulario de editar producto | Se le agrega **un apartado** dentro del formulario |
| Los productos tienen código estable (`productos_carta`) | Nada |
| La tarjeta cae al diseño de texto si no hay foto | Nada, se conserva igual |

En la pantalla, el cambio es literalmente reemplazar **estas cuatro líneas** que ya
están en `src/routes/carta/+page.svelte`:

```svelte
{#if editando && tipo === 'PLATO'}
  <p class="foto-ayuda">
    Foto para la tele: <code>static/fotos-platos/{editando.codigo}.jpg</code>
  </p>
{/if}
```

Ese texto muerto pasa a ser el apartado de subir foto (punto 7). **El resto del
formulario, de la página y del flujo del mesero no se toca.**

### Por qué entonces hay endpoints y un bucket

Porque **una página ya publicada no puede escribir archivos dentro de sí misma**. Hoy
las fotos son archivos estáticos horneados en el despliegue: por eso cargarlas obliga a
copiarlas en la computadora y republicar el sistema entero.

Si solo agregas el botón y no hay dónde guardar la imagen, el botón no tiene a dónde
mandarla. R2 (punto 2) es el "dónde se guarda" y los endpoints (punto 3) son el "cómo
llega y cómo la ve la tele". Son piezas chicas —tres funciones cortas— pero sin ellas el
apartado no funciona.

**No agregues nada más que eso.** Ni galería, ni recorte, ni reordenar fotos, ni fotos
para bebidas, ni cambios en el celular del mesero.

---

## 1. El problema

Parte del personal de cocina **puede no leer con fluidez**. Por eso la tele muestra la
foto del plato: es un requisito de accesibilidad. La
función ya existe y funciona: `src/lib/componentes/FotoPlato.svelte` pinta la imagen
dentro de la tarjeta y, si no hay foto, el marco desaparece y el plato cae al diseño de
texto.

El problema es **cómo se cargan hoy**:

1. Tener la foto en la computadora
2. Copiarla a `static/fotos-platos/` con el nombre exacto del código del producto
3. Ejecutar `desplegar` para republicar el sistema entero

No se puede desde el celular. No se puede desde el local. Y cambiar una sola foto obliga
a republicar todo. Resultado real: **a la fecha no hay ni una foto cargada**, la carpeta
solo tiene el instructivo, y la función que se construyó para la cocinera que no lee no
le sirve a nadie.

**Objetivo:** que el dueño abra "Editar carta" en su celular, toque el plato, tome la
foto o la elija de su galería, y esa foto aparezca en la tele **sin republicar nada**.

---

## 2. Dónde se guardan: R2

Las fotos van a **Cloudflare R2**, el almacén de archivos de Cloudflare. La cuenta ya
tiene la capa gratuita de 10 GB.

El volumen es **fijo y chico**: hay unos 30 platos, o sea unas 30 imágenes. Una foto
reemplaza a la anterior, no se acumulan. Esto **no** crece como un archivo de
comprobantes. Con 30 fotos de 150 KB estamos hablando de menos de 5 MB en total.

### Crear el bucket

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
$env:CI = "true"
cd "C:\dev\nexo-restaurant"
npx.cmd wrangler r2 bucket create nexo-restaurant-fotos
```

### Binding en `wrangler.toml`

Va **dos veces**, igual que ya está el de D1: producción y preview. Si falta el de
preview, los despliegues de vista previa arrancan sin bucket y revientan al pedir una
foto.

```toml
[[r2_buckets]]
binding = "FOTOS"
bucket_name = "nexo-restaurant-fotos"

[[env.preview.r2_buckets]]
binding = "FOTOS"
bucket_name = "nexo-restaurant-fotos"
```

La clave de cada objeto es **el código del producto, sin extensión**: `tarde-lomo-saltado`.
El tipo de imagen se guarda en `httpMetadata.contentType`.

En local, wrangler simula R2 solo. No hace falta configurar nada más para `npm run dev`.

---

## 3. Los tres endpoints

Respetan el sobre de respuesta de siempre y el `ahora` único por petición (§6 del
briefing).

### `GET /api/fotos/[codigo]`

Devuelve la imagen o **404** si no existe. **No** devuelve el sobre JSON: devuelve los
bytes, con su `Content-Type` real.

Cabeceras obligatorias:

```
Content-Type:   el guardado en httpMetadata
Cache-Control:  public, max-age=60, must-revalidate
ETag:           el etag que devuelve R2
```

Y responde **304** si el navegador manda `If-None-Match` y coincide.

### `PUT /api/productos/[codigo]/foto`

Recibe la imagen y la guarda en R2 con clave `codigo`. Valida, en este orden:

- El `codigo` existe en `productos_carta` y su `tipo` es **`PLATO`**. Una bebida no lleva
  foto: rechaza con mensaje claro.
- El tipo de contenido es `image/jpeg`, `image/png` o `image/webp`. Cualquier otra cosa
  se rechaza.
- El cuerpo pesa **300 KB o menos**. Si llega más, se rechaza — el celular ya tenía que
  haberla achicado (punto 4).

Devuelve el sobre normal con los datos de la foto guardada.

### `DELETE /api/productos/[codigo]/foto`

Borra el objeto de R2. **Idempotente**: si no había foto, responde `ok: true` igual.
Es la misma regla que ya cumple "Cancelar pedido".

---

## 4. LA PRIMERA TRAMPA — achicar la foto en el celular

**La imagen se redimensiona en el navegador ANTES de subirla. No en el servidor.**

Una foto de celular moderno pesa entre 3 y 8 MB. Si se sube tal cual:

- el mesero espera medio minuto con el wifi del restaurante
- la tele tiene que bajar 8 MB por plato, por wifi, en un Chromium viejo
- se revienta el límite de tamaño de petición del Worker

En el cliente, con `<canvas>`:

- lado mayor **máximo 800 px**, manteniendo la proporción
- salida **JPEG con calidad 0.8** vía `canvas.toBlob`
- apuntar a **menos de 150 KB**; si sale más, baja la calidad y repite

Una foto de plato a 800 px se ve perfecta en la tarjeta: el marco ocupa un tercio del
ancho de una tarjeta y el alto máximo es 9 rem.

**Recuerda el target ES2018.** `canvas.toBlob` y `URL.createObjectURL` están bien. No uses
sintaxis moderna que rompa el bundle: si el bundle se cae, **la tele muestra pantalla en
blanco**, no un error.

---

## 5. LA SEGUNDA TRAMPA — la tele con la foto vieja

La tele queda encendida **ocho horas seguidas** sin que nadie la recargue.

Si el dueño corrige la foto del lomo saltado a las 11 de la mañana y las cabeceras de
caché están mal puestas, **la cocina sigue viendo la foto anterior hasta la noche**, y
nadie va a entender por qué.

Por eso el `max-age=60` con `must-revalidate` y el ETag del punto 3: la foto nueva entra
como mucho un minuto después, y mientras no cambie el navegador solo recibe 304 y no
vuelve a bajar los bytes.

**No inventes un parámetro `?v=` en la URL.** Obligaría a meter la marca de tiempo de la
foto en la respuesta de `/api/cocina`, que tiene lista blanca de campos por una razón, y a
tocar el payload que ve la tele. Con ETag no hace falta.

---

## 6. `FotoPlato.svelte` — cambio de ruta, y sale código sobrando

**Este componente NO se reescribe.** Se le cambia de dónde saca la imagen y, al hacerlo,
sobra código que hoy existe solo para adivinar la extensión del archivo.

Hoy prueba **cuatro extensiones en orden** (`webp`, `jpg`, `jpeg`, `png`), así que un
plato sin foto genera **cuatro 404** antes de rendirse. Con 9 tarjetas de varios platos
cada una, es un montón de peticiones inútiles cada vez que rota el tablero.

Con el endpoint ya no hay nada que adivinar: el servidor sabe el tipo de imagen. Queda
**una sola petición** a `/api/fotos/{codigo}`, y el ciclo de extensiones (`extensiones`,
`indice`, `probarSiguiente`) se **borra**. Si da 404, `onerror` dispara y el marco
desaparece igual que ahora.

O sea: esta parte **quita** código, no lo agrega.

**Lo que NO debe cambiar:**

- Si no hay foto, el marco se elimina y el plato cae al diseño de texto. Nunca un
  recuadro roto ni un hueco.
- Sigue llamando a `oncambio` cuando la imagen carga o falla: la tarjeta **remide** su
  paginación de renglones con eso. Si lo quitas, se descuadra la tarjeta.
- Las fotos se ven **SOLO en la tele**. Nunca en el celular del mesero.

Retira el camino viejo de `static/fotos-platos/`. Hoy no hay ninguna foto ahí, así que no
hay nada que migrar. Actualiza `static/fotos-platos/COMO-PONER-FOTOS.txt` para que explique
el método nuevo, o bórralo si el archivo ya no aplica.

---

## 7. La pantalla

En `src/routes/carta/+page.svelte`, dentro del formulario, hoy hay esto:

```svelte
{#if editando && tipo === 'PLATO'}
  <p class="foto-ayuda">
    Foto para la tele: <code>static/fotos-platos/{editando.codigo}.jpg</code>
  </p>
{/if}
```

Reemplázalo por un control de verdad, con la misma condición (**solo al editar, y solo si
es PLATO**):

- La **foto actual** en miniatura, si existe
- Un botón grande para **tomar o elegir** la foto:
  `<input type="file" accept="image/*" capture="environment">`
- Un botón para **quitar la foto**, con confirmación de un toque, usando el componente
  `Boton` con `variante="peligro"` y `confirmar`, igual que "Borrar producto"
- Mientras sube, un estado visible: no dejes el botón mudo

En la **lista** de productos, una marca discreta de cuáles platos ya tienen foto. Para
saberlo sin disparar 30 peticiones, lista las claves del bucket de una sola vez con
`env.FOTOS.list()` en el `+page.server.ts` de `/carta`. Son unas 30 llaves.

Texto en **español peruano conversacional. Cero inglés.** Botones cómodos para el pulgar.

---

## 8. Lo que hay que decirle al dueño

**El sistema no tiene contraseña de ningún tipo**, por decisión suya. Con esto,
cualquiera que tenga el enlace puede subir o borrar una foto de la carta.

No agregues autenticación en esta tarea — no está pedida. Pero **déjalo escrito** en el
documento de estado, con esas palabras, para que él decida si quiere ponerle clave más
adelante. El límite de 300 KB y la lista de tipos permitidos son la única defensa que hay.

---

## 9. Cómo verificar

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
$env:CI = "true"
cd "C:\dev\nexo-restaurant"
npm run revisar     # 0 errores, 0 advertencias
npm run build       # exit 0
npm run dev
```

En `http://localhost:5173` (`localhost`, **no** `127.0.0.1`):

1. Entras a `/carta`, editas un **plato** → aparece el control de foto
2. Editas una **bebida** → **no** aparece. Creas un producto nuevo → tampoco, todavía no
   tiene código
3. Subes una foto → se ve la miniatura sin recargar la página
4. **La prueba que importa:** haces un pedido con ese plato, lo mandas a cocina, abres
   `/cocina` **a 1280×720** y la foto sale en la tarjeta, con la cantidad grande legible y
   la tarjeta entera dentro de pantalla
5. Un plato **sin** foto en la misma tele: el marco desaparece y cae al texto. Ni hueco ni
   imagen rota
6. Miras la pestaña de red: **una sola petición** por foto, no cuatro
7. Subes una foto de 5 MB desde el disco → se achica sola por debajo de 150 KB antes de
   salir del navegador
8. Intentas subir un PDF o un archivo raro → lo rechaza con mensaje claro en español
9. **Caché:** con `/cocina` abierta, cambias la foto de ese plato desde `/carta`. En menos
   de un minuto la tele muestra la nueva **sin recargar la página**
10. Borras la foto → la tarjeta vuelve al texto sola
11. **Regresión:** `/`, `/mesa/N`, `/cocina`, `/carta`, `/ventas` y las tres pantallas de
    `/gastos` siguen funcionando igual

Al terminar: detén el servidor y deja la base local como la encontraste — **11 mesas, 39
productos de carta, 10 productos de gasto, 0 sesiones, 0 comandas, 0 items**. Borra las
fotos de prueba del bucket local.

---

## 10. Lo que NO debes hacer

- **NO despliegues a producción.** El dueño decide cuándo publicar. Si te autoriza:
  primero se crea el bucket, después `desplegar`, y el dominio principal tarda unos
  minutos en propagar.
- **NO muestres las fotos en el celular del mesero.** Solo en la tele.
- **NO le pongas foto a las bebidas.**
- **NO redimensiones en el servidor.** Va en el celular, antes de subir.
- **NO uses sintaxis por encima de ES2018.** La tele se queda en blanco, sin aviso.
- **NO metas `setInterval`** en ningún lado, ni audio. Cadenas de `setTimeout` solamente.
- **NO expongas precios ni totales** en nada que toque la vista de cocina.
- **NO ejecutes comandos interactivos** (`wrangler login`): cuelgan. Usa `$env:CI = "true"`.

---

## 11. Al terminar

Crea **`docs/estado/ESTADO-FOTOS.md`** en español simple, para que lo entienda el dueño y no un
programador: cómo se le pone foto a un plato, qué pasa si un plato no tiene, cómo se
cambia, cuánto se demora en verse en la tele, y la advertencia de que no hay contraseña.

Agrega una línea en `docs/BRIEFING-PARA-OTRO-AGENTE.md` diciendo que las fotos ya no van
por `static/fotos-platos/`.

Sé honesto. Si algo quedó a medias o no lo pudiste probar, **dilo explícitamente** en vez
de afirmar que funciona. En este proyecto varios bugs graves solo aparecieron al abrir la
app de verdad, con el código compilando perfecto.
