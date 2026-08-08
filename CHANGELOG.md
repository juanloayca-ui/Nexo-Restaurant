# Changelog

All notable changes to **Nexo Restaurant** are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/).

*Todos los cambios relevantes de **Nexo Restaurant** se documentan aquí. El formato sigue [Keep a Changelog](https://keepachangelog.com/). El detalle honesto por función vive en [`docs/estado/`](docs/estado/).*

## [Unreleased] — built locally, awaiting the owner's go-ahead

- **Dish photos on the kitchen TV**, uploaded from the phone and stored in Cloudflare R2. Falls back to text when a dish has no photo. *(Requires creating the remote R2 bucket before deploying — see `docs/estado/ESTADO-FOTOS.md`.)*
- **Temporary "sold out"** with automatic 3-hour restore, computed on read (no cron). Migration `0007_agotado_temporal.sql`. See `docs/estado/ESTADO-AGOTADO.md`.
- **Configurable product categories** (dishes, drinks, portions, desserts…). Migration `0008_categorias.sql`; each item freezes `va_a_cocina`. See `docs/estado/ESTADO-CATEGORIAS.md`.

## [2026-08-06] — Expenses & sales, deployed

### Added
- **Expenses module** (`/gastos`, `/gastos/panel`, `/gastos/productos`): quick logging by any worker, fixed/variable classification, panel and Excel export. Migrations `0004_egresos.sql`, `0005_tipo_gasto.sql`.
- **Sales dashboard** (`/ventas`): totals, average ticket, sales by hour/shift/category, product ranking, kitchen times, table turnover, and Excel export (library loaded only on demand).
- **Editable menu** (`/carta`): create/edit names, prices, categories and availability with no code and no deploy. Migration `0003_carta_en_base.sql` seeds the initial catalogue into D1.

## [2026-08-05] — Stage 1, deployed

### Added
- **Waiter view** (phone): 11-table floor, automatic menu by shift, add dishes with quantity and frequent notes, send to kitchen, mark delivered, edit with a visible mark, void a dish, drinks, charge & close, 15-minute forgotten-dish blink.
- **Kitchen view** (smart TV): read-only, large type, dark background, 3-column grid, minutes elapsed, age-based borders, `(edited)` in red, no prices, no drinks, 3-second refresh, automatic pagination.
- **"Left the kitchen"** button per order card, operable with the TV remote, with a ~6-second undo window.
- **Cancel order** endpoint and one-tap confirmation.
- Core schema and the closed-sale archive (date, time, shift, table, diners, per-dish price, kitchen time, table rotation). Migration `0001_esquema.sql`.

### Notes
- Deliberately excludes authentication, sound, and a custom domain (see `SECURITY.md` and `docs/CONTRATO.md`).
- Not yet validated on real venue hardware (smart TV + waiter phones during a full service).
