> **✅ COMPLETADA — documento archivado.** Esta orden de trabajo ya fue implementada.
> Se conserva como registro histórico de cómo se construyó el módulo; **no es una tarea
> pendiente**. Para el estado actual, ver [`../estado/`](../estado/) y el
> [`CHANGELOG.md`](../../CHANGELOG.md).

# Prompt para arrancar a Codex — subir fotos de los platos

Pega el bloque de abajo tal cual en una sesión **nueva** de Codex.
Es corto a propósito: el detalle vive en los documentos, no en el prompt, para no
quemarle el contexto antes de empezar.

---

```
Proyecto: C:\dev\nexo-restaurant

Sistema de pedidos salón-cocina de un restaurante en Cajabamba, Perú.
SvelteKit + TypeScript sobre Cloudflare Pages, base D1. Todo el texto visible
va en español peruano. El build apunta a ES2018 porque la cocina lo ve en una
smart TV con Chromium viejo.

Lee estos dos archivos, en este orden, antes de tocar código:

  1. docs/BRIEFING-PARA-OTRO-AGENTE.md   (contexto del proyecto entero)
  2. docs/historial/TAREA-CODEX-SUBIR-FOTOS.md     (tu tarea, completa)

La fuente de verdad técnica es docs/CONTRATO.md: nombres de tabla, campos,
formas de JSON y tokens de diseño salen de ahí.

Entorno Windows, tres trampas que te van a costar tiempo si no las sabes:

  - Node es PORTÁTIL. Antes de cualquier npm o npx:
      $env:Path = "C:\dev\node-portable;" + $env:Path
  - La política de PowerShell es Restricted: usa npx.cmd, no npx.
  - Wrangler pide confirmación y cuelga el shell: $env:CI = "true"

Reglas de trabajo:

  - NO despliegues a producción. El dueño decide cuándo publicar.
  - No basta con que compile. Levanta el servidor y prueba el flujo de verdad
    en el navegador, en http://localhost:5173 (localhost, NO 127.0.0.1).
    En este proyecto varios bugs graves solo aparecieron al abrir la app, con
    el código compilando perfecto y las auditorías dándolo por bueno.
  - Al terminar: npm run revisar y npm run build limpios, servidor detenido y
    base local como la encontraste.
  - Reporta con honestidad. Si algo quedó a medias o no lo pudiste probar,
    dilo explícitamente en vez de afirmar que funciona.

Empieza leyendo los dos documentos y dime qué entendiste antes de escribir
código.
```

---

## Si Codex se queda sin contexto a la mitad

Que escriba en qué punto quedó dentro de `docs/estado/ESTADO-FOTOS.md` antes de que se le
acabe, y arranca una sesión nueva con el mismo prompt agregándole una línea:

```
Ya hay trabajo avanzado. Lee también docs/estado/ESTADO-FOTOS.md y continúa desde ahí.
```
