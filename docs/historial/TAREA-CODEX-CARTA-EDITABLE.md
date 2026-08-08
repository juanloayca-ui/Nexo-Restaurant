> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Orden de trabajo — Carta editable desde la app

**Antes de empezar, lee `docs/BRIEFING-PARA-OTRO-AGENTE.md` y `docs/CONTRATO.md`.**
Este documento asume que ya los leíste.

---

## El objetivo

Que el mesero pueda **agregar, editar, activar y desactivar** platos y bebidas desde su
celular, sin tocar código y sin que nadie despliegue nada.

El caso que lo motiva: un cliente pide un plato que no está en la carta. Hoy el mesero
**no puede venderlo** y se queda trabado.

---

## El problema de fondo

Hoy la carta vive en `src/lib/carta.ts`, un archivo de configuración de TypeScript.
Para editarla hay que tocar código y volver a desplegar. **Hay que moverla a D1.**

---

## Qué hay que construir

### 1. Migración `migrations/0003_carta_en_base.sql`

Tabla nueva para los productos de la carta. Campos mínimos:

| Campo | Notas |
|---|---|
| `codigo` | Clave estable, la que ya usan los items. **No cambia nunca**, aunque cambie el nombre |
| `nombre` | Texto visible |
| `precio_centavos` | Entero. Nunca flotantes para dinero |
| `carta_id` | `TARDE` / `NOCHE` / `DOMINGOS` |
| `tipo` | `PLATO` / `BEBIDA` |
| `activo` | 0/1 — para "se acabó el cuy" sin borrar el plato |
| `creado_en`, `actualizado_en` | epoch ms UTC |

**Siembra la tabla con los platos que hoy están en `src/lib/carta.ts`**, respetando sus
códigos actuales exactamente. Si cambias un código, rompes la relación con los items ya
vendidos.

### 2. Endpoints

Siguiendo el patrón exacto de los que ya existen (mira
`src/routes/api/mesa/[numero]/liberar/+server.ts` como molde):

```
GET    /api/carta                    ← ya existe, ahora lee de D1 en vez del archivo
POST   /api/productos                ← crear
PATCH  /api/productos/[codigo]       ← editar nombre, precio, carta, tipo
POST   /api/productos/[codigo]/activo ← activar / desactivar
DELETE /api/productos/[codigo]       ← borrar (ver la advertencia de abajo)
```

**Todo el SQL va en `src/lib/servidor/consultas.ts`**, nunca dentro del endpoint.

### 3. Pantalla en la app del mesero

Una vista nueva para administrar la carta. Debe permitir:

- Ver los productos agrupados por carta (tarde / noche / domingos) y por tipo
- Agregar uno nuevo: nombre, precio, carta, tipo
- Editar nombre y precio de uno existente
- Activar / desactivar con un toque (es lo que más se va a usar en servicio)
- Borrar

**Sin contraseña.** Decisión del cliente, ya advertido del riesgo. No la agregues.

Cuidado con la usabilidad: se usa desde un celular, de pie y apurado. Objetivos táctiles
de 48 px mínimo, igual que el resto de la app.

---

## Las cinco trampas de esta tarea

**1. No reescribas el histórico.**
Los items ya vendidos guardan su propio `nombre` y `precio_centavos` en la tabla `items`.
Cambiar el precio de un producto **no debe** alterar ninguna venta pasada ni ningún item
de una mesa abierta. Si al cambiar un precio se mueve el total de una mesa ya cobrada,
está mal.

**2. Borrar un producto no puede romper nada.**
Los items viejos apuntan a códigos que podrían dejar de existir. Como el item guarda su
propio nombre y precio, tiene que seguir mostrándose bien. **Verifícalo de verdad**:
crea un producto, véndelo, bórralo de la carta, y comprueba que la venta y la mesa se
siguen viendo correctamente.

**3. `activo = 0` ya tiene un comportamiento definido y hay que conservarlo.**
Hoy un producto inactivo:
- No aparece en la carta que ve el mesero
- Y si alguien fuerza el pedido por API, el servidor lo **rechaza** con
  *"Ese plato ya no está en la carta de hoy."*

Ese segundo comportamiento es fácil de perder en la migración. No lo pierdas.

**4. El orden alfabético se garantiza en código, no en los datos.**
Hoy la carta se ordena alfabéticamente al servirse, no se confía en el orden del archivo.
Mantenlo así.

**5. La carta se cachea en el cliente.**
Hay un `REFRESCO_CARTA_MS` en `src/lib/constantes.ts`. Si el mesero agrega un plato, tiene
que verlo aparecer sin recargar a mano. Comprueba que el refresco lo trae.

---

## Cómo verificar antes de dar esto por terminado

```powershell
$env:Path = "C:\dev\node-portable;" + $env:Path
cd "C:\dev\nexo-restaurant"
npm run base:local      # aplica la migración nueva
npm run revisar         # tiene que dar 0 errores
npm run build           # tiene que dar exit 0
npm run dev             # y AHORA pruébalo de verdad en el navegador
```

**No basta con que compile.** Abre `http://localhost:5173` (ojo: `localhost`, no
`127.0.0.1` — Vite escucha en IPv6) y comprueba con tus ojos:

1. La carta se ve igual que antes de la migración, con los mismos platos y precios
2. Agregas un plato nuevo y aparece en la carta del turno correspondiente
3. Lo pides en una mesa, lo envías a cocina, y sale en `/cocina`
4. Cambias su precio → las mesas ya cobradas **no** se mueven
5. Lo desactivas → desaparece de la carta y la API rechaza pedirlo
6. Lo borras → las ventas viejas que lo incluían se siguen viendo bien

Al terminar: detén el servidor y deja la base local limpia
(11 mesas, sin sesiones ni comandas de prueba).

---

## Lo que NO debes hacer

- **NO despliegues a producción.** El restaurante ya está usando el sistema en vivo.
  Deja los cambios probados en local; el dueño decide cuándo publicar con `desplegar`.
- **NO toques la vista de cocina** (`src/routes/cocina/`). Está verificada y funcionando.
- **NO agregues contraseñas.** Decisión explícita del cliente.
- **NO borres `src/lib/carta.ts`** hasta que la migración esté probada y funcionando;
  sirve como respaldo de los datos originales.
- **NO ejecutes comandos interactivos** (`wrangler login`, generadores sin flags):
  cuelgan el proceso. Para wrangler usa `$env:CI = "true"`.

---

## Al terminar

Escribe `docs/estado/ESTADO-CARTA-EDITABLE.md` en español simple — el dueño **no programa** —
con: qué quedó hecho, qué falta, cómo probarlo y qué debe revisar él.

Sé honesto: si algo quedó a medias o no lo pudiste probar, dilo en vez de afirmar que
funciona.
