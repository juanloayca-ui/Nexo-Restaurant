# Deployment

Nexo Restaurant targets Cloudflare Pages with Pages Functions, D1, and R2.

## Before deploying

1. Create a Cloudflare account and authenticate Wrangler locally.
2. Copy `wrangler.example.toml` to `wrangler.toml`.
3. Create separate production and preview resources.
4. Add the resulting resource identifiers only to the ignored local configuration or to your private CI configuration.
5. Decide how access will be controlled.

## Access-control warning

The application currently has no login or role checks. Do not publish a real restaurant deployment on an unrestricted URL. Cloudflare Access can provide a temporary perimeter, but application-level roles are still recommended for a production product.

## Commands

```bash
npm install
npx wrangler login
npm run db:create
npm run db:migrate:remote
npm run build
npm run deploy
```

Wrangler prints resource identifiers during creation. Keep terminal captures and CI logs private if they contain account-specific information.

## Post-deployment checks

- Confirm that D1 and R2 bindings exist in production and preview.
- Test a read and a controlled write using non-sensitive demo data.
- Confirm that unauthorized visitors cannot reach operational or administrative routes.
- Confirm that the kitchen display refreshes and that menu images load.
- Remove demo data before operational use.

Never deploy migrations or application code during restaurant service without an operational rollback plan.
