# Nexo Restaurant

**English** · [Español](README.es.md)

Open-source restaurant operations software for order taking, kitchen display, menu management, sales reporting, and expense tracking. Nexo Restaurant runs as a web application on Cloudflare and is designed for phones, tablets, and kitchen displays.

> **Project status:** early-stage and under active development. The first real-world validation is taking place at Sabores Andinos, a restaurant in Peru. The current release still includes some pilot-specific operating rules; see [Current status](#current-status).

## What is Nexo Restaurant?

Nexo Restaurant connects front-of-house and kitchen workflows without requiring a native app. Staff open the system in a browser, send orders to a kitchen display, manage the menu, close tables, and review sales and expenses.

The repository contains the reusable software project. **Sabores Andinos is the first implementation and validation environment, not the name or scope of the product.**

## Why it exists

Small restaurants often coordinate orders with paper tickets or disconnected tools. Nexo Restaurant provides one shared operational view while keeping the deployment lightweight and affordable.

## Features

- Table and order management for front-of-house staff.
- Browser-based kitchen display with live polling and age indicators.
- Editable menus, categories, prices, availability, and dish photos.
- Order lifecycle actions including send, edit, cancel, deliver, and close.
- Sales dashboard and spreadsheet export.
- Expense entry, categorization, reporting, and spreadsheet export.
- Cloudflare D1 persistence and R2 image storage.
- Responsive layouts for mobile devices and kitchen displays.

Authentication, payment processing, tax receipts, inventory, multi-location management, and offline operation are not implemented yet.

## Architecture

```mermaid
flowchart LR
    M["Waitstaff / administration<br/>Mobile browser"] --> P["Cloudflare Pages<br/>SvelteKit UI"]
    K["Kitchen<br/>Display browser"] --> P
    D["Dashboard<br/>Web browser"] --> P
    P --> W["Pages Functions<br/>Cloudflare Workers runtime"]
    W --> DB["Cloudflare D1<br/>Orders, menu, sales, expenses"]
    W --> R2["Cloudflare R2<br/>Dish photos"]
```

The clients poll the same SvelteKit application. There is no separate application server, native mobile app, WebSocket service, or AI component.

More detail is available in [docs/architecture.md](docs/architecture.md).

## Tech stack

- SvelteKit 2 and Svelte 5
- TypeScript
- Vite
- Cloudflare Pages and Workers runtime
- Cloudflare D1 (SQLite)
- Cloudflare R2
- SheetJS for spreadsheet exports

## Current status

The core order, kitchen, menu, sales, expense, and photo flows are implemented. The project should currently be treated as a pilot rather than a production-ready general-purpose platform.

Known limitations include:

- no authentication or role-based access control;
- operating hours, timezone, currency, and table range still reflect the first pilot;
- no automated test suite yet;
- no offline mode;
- one restaurant per deployment.

Do not expose an operational deployment to the public internet without adding an access-control layer. See [SECURITY.md](SECURITY.md).

## Real-world validation

Sabores Andinos is the first restaurant validating the workflow in a real operating environment. It has informed the mobile interaction model, kitchen-display constraints, polling strategy, and reporting requirements.

Public documentation intentionally excludes personal information, credentials, live infrastructure identifiers, and private operational data. See the sanitized [case study](docs/case-studies/sabores-andinos.md).

## Getting started

### Requirements

- Node.js 20.19 or newer
- npm
- A Cloudflare account only if you want to deploy remotely

```bash
git clone https://github.com/juanloayca-ui/Nexo-Restaurant.git
cd Nexo-Restaurant
npm install
```

Create your local Wrangler configuration:

```bash
cp wrangler.example.toml wrangler.toml
```

On PowerShell, use:

```powershell
Copy-Item wrangler.example.toml wrangler.toml
```

Apply the local migrations and start the development server:

```bash
npm run db:migrate:local
npm run dev
```

Open `http://localhost:5173`.

## Development

```bash
npm run dev          # development server
npm run check        # Svelte and TypeScript checks
npm run build        # production build
npm run preview      # preview the production build
```

The application currently uses Spanish UI copy because the first validation is in Peru. Code and public project documentation may use English where it improves international collaboration.

See [docs/configuration.md](docs/configuration.md) before adapting the system to another restaurant.

## Deployment

1. Copy `wrangler.example.toml` to the ignored `wrangler.toml` file.
2. Create a D1 database and an R2 bucket in your own Cloudflare account.
3. Replace the placeholders in `wrangler.toml` with your resource identifiers.
4. Apply migrations remotely.
5. Build and deploy the application.

```bash
npm run db:create
npm run db:migrate:remote
npm run build
npm run deploy
```

Detailed instructions and access-control warnings are in [docs/deployment.md](docs/deployment.md).

## Documentation

Start at the [documentation index](docs/README.md), which maps both sets below.

**English guides**

- [Architecture](docs/architecture.md)
- [Configuration](docs/configuration.md)
- [Deployment](docs/deployment.md)
- [Operating guide](docs/operations.md)
- [Project status and roadmap](docs/roadmap.md)
- [Sabores Andinos validation case](docs/case-studies/sabores-andinos.md)
- [Screenshots plan](docs/screenshots/README.md)

**In-depth engineering material (Spanish)**

- [`docs/CONTRATO.md`](docs/CONTRATO.md) — normative technical contract: schema, types, API contracts, business rules and design tokens. The source of truth before changing behaviour.
- [`docs/HANDOFF.md`](docs/HANDOFF.md) — engineering onboarding: architecture, decisions and environment pitfalls.
- [`docs/COMO-SE-USA.md`](docs/COMO-SE-USA.md) — end-user manual by role (waitstaff, kitchen, administration).
- [`docs/estado/`](docs/estado/) — honest per-feature status reports, including what could not be tested.
- [`docs/historial/`](docs/historial/) — archived work orders showing how each module was built.

Release history is in [CHANGELOG.md](CHANGELOG.md).

> Seed data in this repository is generic (11 tables of 4 seats, no preloaded menu). Documents that mention concrete dishes, prices or seat counts describe the Sabores Andinos installation, not a fresh deployment.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, scope, and review expectations, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations.

Before changing behaviour, read the relevant section of [`docs/CONTRATO.md`](docs/CONTRATO.md).

Security issues should not be filed as public issues. Follow [SECURITY.md](SECURITY.md).

## Roadmap

Near-term priorities are access control, configuration extraction, automated tests, a sanitized demo environment, and broader restaurant validation. The roadmap does not imply delivery dates. See [docs/roadmap.md](docs/roadmap.md).

## License

Licensed under the [Apache License 2.0](LICENSE).
