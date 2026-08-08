# Documentation · Documentación

Nexo Restaurant keeps two complementary sets of documentation:

- **English guides** — concise, product- and operator-oriented. Start here if you are
  evaluating, deploying or contributing to the project.
- **Documentación en español** — the in-depth engineering material written during the
  original build: the normative technical contract, the end-user manual, and honest
  per-feature status reports. Spanish is the language of the product and of its first
  users, and this material is kept as-is rather than summarised.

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

## Documentación en español

| Documento | Para quién | Qué es |
|---|---|---|
| [`CONTRATO.md`](CONTRATO.md) | Desarrolladores | **Contrato técnico normativo.** Fuente de verdad: esquema de base, tipos, contratos de API, reglas de negocio y tokens de diseño. Se lee antes de tocar código. |
| [`HANDOFF.md`](HANDOFF.md) | Desarrolladores nuevos | Onboarding de ingeniería: arquitectura, decisiones, estado del código y trampas del entorno. |
| [`COMO-SE-USA.md`](COMO-SE-USA.md) | Equipo del restaurante | Manual del usuario final, separado por rol: meseros, cocina y administración. Imprimible. |
| [`estado/`](estado/) | Quien evalúa el estado real | Informes por función, **incluyendo lo que no se pudo probar**. |
| [`historial/`](historial/) | Contexto histórico | Órdenes de trabajo ya **completadas**: cómo se construyó cada módulo. No son tareas pendientes. |

### Informes de estado por función

- [`estado/ESTADO-ETAPA-1.md`](estado/ESTADO-ETAPA-1.md) — núcleo: salón, mesa, cocina, cobro
- [`estado/ESTADO-CARTA-EDITABLE.md`](estado/ESTADO-CARTA-EDITABLE.md) — carta editable
- [`estado/ESTADO-DASHBOARD.md`](estado/ESTADO-DASHBOARD.md) — panel de ventas
- [`estado/ESTADO-EGRESOS.md`](estado/ESTADO-EGRESOS.md) — módulo de gastos
- [`estado/ESTADO-FOTOS.md`](estado/ESTADO-FOTOS.md) — fotos de platos (R2)
- [`estado/ESTADO-AGOTADO.md`](estado/ESTADO-AGOTADO.md) — "se acabó" temporal
- [`estado/ESTADO-CATEGORIAS.md`](estado/ESTADO-CATEGORIAS.md) — categorías configurables

---

## Two things worth knowing before you read

**1. Seed data is generic; the reports describe a specific venue.**
This repository ships **generic starter data** — 11 tables of 4 seats and no preloaded
menu — so that any restaurant can deploy it. The status reports and the case study, by
contrast, describe the **Sabores Andinos** deployment, which has its own seat layout and
its own menu. Where a document mentions concrete dish names, prices or seat counts, it is
describing that real installation, not what you get from a fresh `db:migrate:local`.

*Este repositorio incluye **datos semilla genéricos** (11 mesas de 4 sillas, sin carta
precargada). Los informes de estado describen el despliegue real de Sabores Andinos, con
su propia distribución de mesas y su propia carta.*

**2. Documents can drift; the code and the server cannot.**
If a document and the running system disagree, **the system wins**. Verify before trusting
any claim about what is deployed:

```bash
npx wrangler d1 migrations list <your-database> --remote
npx wrangler pages deployment list --project-name <your-project>
```

---

> **Golden rule / Regla de oro:** for table names, field shapes, JSON contracts or
> contracted behaviour, [`CONTRATO.md`](CONTRATO.md) is the source of truth.
