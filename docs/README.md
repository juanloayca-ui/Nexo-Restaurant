# Documentation · Documentación

Two complementary sets. **English guides** are product- and operator-oriented: start there
to evaluate, deploy or contribute. **La documentación en español** is the in-depth
engineering material, and it is the authoritative description of how the system behaves.

---

## English guides

| Document | What's inside |
|---|---|
| [`architecture.md`](architecture.md) | System design, data flow and key decisions |
| [`configuration.md`](configuration.md) | Environment, bindings and configuration options |
| [`deployment.md`](deployment.md) | Deploying to Cloudflare Pages, D1 and R2 |
| [`operations.md`](operations.md) | Running the system day to day |
| [`roadmap.md`](roadmap.md) | What's planned next |
| [`case-studies/sabores-andinos.md`](case-studies/sabores-andinos.md) | The first real-world deployment |
| [`hardware/TV_SETUP.md`](hardware/TV_SETUP.md) | Using a television as the kitchen display |

## Documentación vigente (español)

Contrastada con el repositorio y producción el **7 de agosto de 2026**. Seis documentos
activos; no hace falta leer el archivo histórico para trabajar en el proyecto.

### Orden de lectura

1. [`ESTADO-ACTUAL.md`](ESTADO-ACTUAL.md) — qué existe hoy y qué está publicado.
2. [`PENDIENTES.md`](PENDIENTES.md) — qué falta, en orden de prioridad.
3. [`CONTRATO.md`](CONTRATO.md) — fuente de verdad técnica; lectura obligatoria antes de
   cambiar código.
4. [`CONTEXTO.md`](CONTEXTO.md) — producto, usuarios, arquitectura y decisiones permanentes.
5. [`COMO-SE-USA.md`](COMO-SE-USA.md) — operación cotidiana para meseros, cocina y dueño.
6. [`ARCHIVO-HISTORICO.md`](ARCHIVO-HISTORICO.md) — índice de especificaciones y reportes
   antiguos.

### Jerarquía de autoridad

Si dos documentos discrepan, se resuelve en este orden:

1. Código y estado verificado de producción.
2. `CONTRATO.md` para reglas técnicas y de negocio.
3. `ESTADO-ACTUAL.md` para implementación y despliegue.
4. `PENDIENTES.md` para trabajo abierto.
5. `CONTEXTO.md` y `COMO-SE-USA.md`.
6. [`archivo/`](archivo/) solo como antecedente histórico.

No uses un `TAREA-*`, un `ESTADO-*` antiguo ni el handoff archivado para decidir el estado
vigente: describen momentos anteriores y se conservan únicamente para trazabilidad.

### Regla para próximos cambios

Al terminar una funcionalidad: actualizar `ESTADO-ACTUAL.md`, retirar o actualizar su
entrada en `PENDIENTES.md`, cambiar `CONTRATO.md` solo si cambió una regla contractual, y
guardar la especificación detallada en `archivo/` si ya no es trabajo activo.

---

## Two things worth knowing

**1. Seed data is generic; the reports describe a specific venue.**
This repository ships **generic starter data** — eleven tables of four seats and no
preloaded menu — so any restaurant can deploy it. The Spanish status reports and the case
study describe the first real installation, which has its own layout and its own menu.
Concrete dish names, prices or seat counts belong to that installation, not to a fresh
`npm run db:migrate:local`.

**2. Documents drift; the running system does not.**
If a document and the deployed system disagree, **the system wins**.
