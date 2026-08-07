# Architecture

Nexo Restaurant is a SvelteKit application deployed to Cloudflare Pages. Server routes run in the Cloudflare Workers runtime, D1 stores relational data, and R2 stores dish photos.

```mermaid
flowchart TB
    subgraph Clients
        A["Front of house"]
        B["Kitchen display"]
        C["Menu and reporting"]
    end
    subgraph Cloudflare
        P["Pages: static assets and SvelteKit UI"]
        F["Pages Functions: API routes"]
        D1["D1: operational and reporting data"]
        R2["R2: dish photos"]
    end
    A <--> P
    B <--> P
    C <--> P
    P <--> F
    F <--> D1
    F <--> R2
```

## Client applications

All interfaces are routes in the same web application:

- `/` and `/mesa/[numero]`: room and table workflow;
- `/cocina`: kitchen display;
- `/carta`: menu administration;
- `/ventas`: sales reporting;
- `/gastos`, `/gastos/panel`, and `/gastos/productos`: expense workflows.

The clients use polling rather than WebSockets. Polling intervals differ by screen and are defined in `src/lib/constantes.ts`.

## Server layer

SvelteKit server routes under `src/routes/api/` validate requests and call the domain queries in `src/lib/servidor/`. There is no separate server process.

## Storage

- D1 holds tables, orders, kitchen tickets, menu items, sales, availability history, and expenses.
- R2 holds dish photos. D1 stores the photo update timestamp used for cache invalidation.

Database changes are ordered migrations under `migrations/`.

## Security boundary

The current application does not implement authentication or authorization. A deployment must be protected by an external access layer or by a future application-level identity system before it handles real private data on a public URL.

## Current configuration boundary

The runtime still contains pilot-specific defaults for timezone, currency, operating periods, and table range. These constraints are documented honestly and are scheduled to move into deployment configuration before a stable release.
