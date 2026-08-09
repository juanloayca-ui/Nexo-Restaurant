# Changelog

All notable changes to **Nexo Restaurant** are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/).

Per-feature detail lives in [`docs/ESTADO-ACTUAL.md`](docs/ESTADO-ACTUAL.md) (current
state) and [`docs/PENDIENTES.md`](docs/PENDIENTES.md) (open work).

## [2026-08-07] — Kitchen display simplified

Changes made after real density testing on the venue's television.

### Changed
- **The kitchen board is text-only.** Dish photos are no longer rendered on the kitchen
  screen: at real viewing distance they consumed too much space per card. Photos remain
  stored in R2 and manageable from the menu editor for future use.
- **No pagination and no automatic rotation.** The board shows every live order at once
  in an adaptive grid (up to ten cards). Beyond that it announces manual overflow instead
  of cycling pages. The `TARJETAS_POR_PAGINA_COCINA` and `ROTACION_PAGINA_COCINA_MS`
  constants were removed.
- **Voided items disappear completely** from `/mesa/N` and `/cocina` instead of remaining
  struck through. They are still stored with their void mark and timestamp, so history and
  reporting are unaffected. The `GRACIA_ANULADO_MS` grace period was removed.

### Documentation
- Reorganised into a single active set (`ESTADO-ACTUAL`, `PENDIENTES`, `CONTEXTO`,
  `CONTRATO`, `COMO-SE-USA`) with earlier material preserved under `docs/archivo/`.
- Added [`docs/hardware/TV_SETUP.md`](docs/hardware/TV_SETUP.md): how to stop a
  manufacturer screensaver from covering the kitchen display, with the diagnosis and the
  fix used on the first real installation.

## [2026-08-06] — Availability, categories, expenses and sales

### Added
- **Configurable product categories** (dishes, drinks, portions…). Each item freezes
  `va_a_cocina`, so changing a category never moves orders that already exist.
- **Temporary "sold out"** with automatic three-hour restore, computed on read — no cron,
  no scheduled job. Can also be set with a long press from the table screen.
- **Expenses module** (`/gastos`, `/gastos/panel`, `/gastos/productos`): quick logging by
  any worker, fixed/variable classification, panel and spreadsheet export.
- **Sales dashboard** (`/ventas`): totals, average ticket, sales by hour, shift and
  category, product ranking, kitchen times, table turnover and spreadsheet export. The
  spreadsheet library loads only when the export button is pressed.
- **Editable menu** (`/carta`): names, prices, categories and availability, with no code
  change and no deploy.
- **Dish photos** uploaded from a phone and stored in Cloudflare R2.

## [2026-08-05] — First working system

### Added
- **Waitstaff view**: floor overview, automatic menu by day and time, quantities and
  frequent notes, send to kitchen, mark delivered, edit with a visible mark, void a dish,
  charge and close. A dish left undelivered for fifteen minutes blinks as a reminder.
- **Kitchen view** (television): read-only, large type, dark background, minutes elapsed
  and age-based border colours. Never shows prices, totals or drinks.
- **"Left the kitchen"** per order card, operable with the television remote, with a short
  undo window.
- **Cancel an order** and release the table.
- Core schema and the closed-sale archive: date, time, shift, table, diners, per-dish
  price, kitchen time and table turnover.

### Notes
- No authentication, no sound and no custom domain, by explicit decision. See
  [`SECURITY.md`](SECURITY.md).
- Not yet validated over a full service on the venue's own television and phones.
