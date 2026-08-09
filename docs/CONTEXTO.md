# Contexto del proyecto — Sabores Andinos

## Producto

Sistema web para reemplazar la comandera de papel entre el salón y la cocina de un
restaurante real en Perú. El mesero toma pedidos desde su celular y
la cocina los ve en una smart TV.

No es una caja ni un sistema de facturación. También incorpora reportes de ventas y un
módulo independiente de egresos para apoyar la administración del negocio.

La dirección del producto es deliberadamente modular: resolver un problema operativo
concreto, probarlo en el restaurante y recién entonces avanzar al siguiente. No se busca
convertirlo de golpe en un ERP. **Ingresos y egresos permanecen separados**, aunque
compartan proyecto y base de datos.

## Usuarios y restricciones reales

- Meseros: celulares Android personales de gama media, desde el navegador.
- Cocina: smart TV con navegador antiguo, sin teclado ni mouse.
- Parte del personal de cocina puede no leer con fluidez. Las fotos se probaron en la TV, pero ocuparon demasiado
  alto y redujeron la cantidad de platos visibles; la decisión vigente prioriza cantidades
  grandes, nombres con ancho completo e indicaciones visuales, sin fotos en `/cocina`.
- El registro de gastos también debe funcionar para una persona que reconoce productos y
  números, pero no lee ni escribe: poco texto, productos reconocibles, botones grandes y
  entrada numérica.
- No se instala ninguna aplicación y no hay computadora en el local.
- La interfaz debe ser simple, táctil y en español peruano conversacional.
- El flujo principal debe seguir siendo: **mesa → producto → enviar a cocina**.

## Arquitectura

| Pieza | Decisión |
| --- | --- |
| Interfaz y servidor | SvelteKit, Svelte 5 y TypeScript |
| Hosting | Cloudflare Pages |
| Base de datos | Cloudflare D1 (SQLite) |
| Fotos | Cloudflare R2 |
| Sincronización | Sondeo con `fetch`; no WebSockets |
| Compatibilidad | Build dirigido a ES2018 por la smart TV |
| Zona horaria | `America/Lima` |

El proyecto está en `C:\dev\nexo-restaurant` y producción en
`https://tu-proyecto.pages.dev`.

## Pantallas principales

| Ruta | Uso |
| --- | --- |
| `/` | Salón y estado de las 11 mesas |
| `/mesa/N` | Tomar y administrar el pedido de una mesa |
| `/cocina` | Comandas en la smart TV |
| `/carta` | Productos, categorías, disponibilidad y fotos |
| `/ventas` | Ventas, estadísticas y exportación a Excel |
| `/gastos` | Registrar egresos |
| `/gastos/panel` | Analizar y exportar egresos |
| `/gastos/productos` | Administrar productos de gasto |

## Reglas que no deben romperse

- Domingo siempre usa Domingos Criollos; sábado requiere selección manual; de lunes a
  viernes, Tarde empieza a las 11:30 y Noche a las 19:00.
- La jornada de ventas corta a las 06:00, pero ese corte nunca elige la carta.
- Las bebidas suman a la cuenta y no aparecen en cocina.
- Cocina nunca recibe precios ni totales, ni siquiera ocultos en el JSON.
- Un ítem congela nombre, precio, categoría, carta y `va_a_cocina`; editar el catálogo no
  altera pedidos o ventas anteriores.
- `items.entregado_en` significa que el mesero lo dejó en la mesa.
- `comandas.salida_en` significa que salió de cocina. No son el mismo hecho.
- Editar un ítem no reinicia el tiempo ni reordena la comanda.
- El agotado temporal dura tres horas por cálculo contra el reloj del servidor. No usa
  cron, `setInterval`, barridos ni temporizadores de tres horas.
- La TV consulta cada tres segundos y debe seguir funcionando durante un turno completo.
- No hay audio y se respeta `prefers-reduced-motion`.
- El sistema actualmente no tiene autenticación.
- La operación y los reportes no deben mezclarse en una pantalla ejecutiva gigante sin
  una necesidad validada por el restaurante.

El detalle normativo, SQL, tipos, endpoints y reglas de interfaz está en `CONTRATO.md`.

## Modelo de datos resumido

- `mesas`: 11 mesas fijas.
- `sesiones_mesa`: una ocupación completa, desde abrir hasta cobrar o liberar.
- `comandas`: cada envío a cocina.
- `items`: renglones congelados del pedido.
- `productos_carta`: catálogo editable y disponibilidad.
- `categorias_producto`: categorías dinámicas y destino de cocina.
- `historial_disponibilidad`: hechos de agotado y restauración manual.
- `productos_gasto` y `gastos`: catálogo y registros del módulo de egresos.

## Decisiones explícitas del dueño

- Sin sonido.
- Sin contraseñas por ahora.
- Las cancelaciones se eliminan sin historial, por decisión consciente del dueño.
- Las fotos se administran desde `/carta` y se conservan en R2, pero la cocina no las muestra
  en la versión actual por una decisión operativa tomada después de pruebas reales.
- Exportación a Excel, no CSV.
- Sin dominio propio por ahora.

## Método de evolución del producto

El ciclo de trabajo que mejor representa el proyecto es:

**problema real → solución pequeña → especificación → implementación → prueba →
observación del restaurante → nueva iteración**.

Las observaciones de trabajadores durante la práctica tienen más peso que una función
inventada desde escritorio. Así aparecieron Porciones, el agotado desde la mesa y su
restauración temporal.

No se debe sobreingenierizar, cambiar de stack por moda ni sacrificar velocidad operativa
por estética. La memoria del proyecto vive en el repositorio, no en una conversación con
una IA. Cada agente debe leer el índice y los documentos canónicos, verificar el estado
real y dejar actualizado el estado al terminar.

## Direcciones futuras, todavía no comprometidas

Estas ideas explican hacia dónde podría crecer el producto, pero no son requisitos ni
autorizan implementación:

- identidad visual y branding profesional, después de estabilizar la operación;
- explorar delivery como servicio local;
- un panorama ejecutivo de ingresos menos egresos, sin fusionar prematuramente módulos;
- separar marca y configuración para evaluar una versión reutilizable en otros
  restaurantes;
- más automatización solo cuando los datos de uso real demuestren su necesidad.

## Forma de trabajar

Antes de modificar código, leer `CONTRATO.md` completo y revisar `PENDIENTES.md`. Después:

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
npm.cmd run revisar
npm.cmd run build
```

En PowerShell se prefieren ejecutables `.cmd`; la política local bloquea scripts `.ps1`
ejecutados directamente. Las rutas con corchetes necesitan `-LiteralPath`.

No desplegar ni modificar D1 o R2 remotos sin autorización explícita. Para conocer el
estado real, comprobar Cloudflare; no asumirlo a partir de un informe antiguo.
