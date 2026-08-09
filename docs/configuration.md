# Configuration

Nexo Restaurant currently separates Cloudflare resource identifiers from the tracked repository through `wrangler.example.toml`.

## Local configuration

Copy the example file before running migrations or Wrangler commands:

```bash
cp wrangler.example.toml wrangler.toml
```

The resulting `wrangler.toml` is ignored by Git. Never commit account IDs, database IDs, production URLs, API tokens, or backup copies of live configuration.

## Cloudflare resources

Create one D1 database and one R2 bucket per environment. Replace these placeholders in the local configuration:

- `REPLACE_WITH_YOUR_D1_DATABASE_ID`
- `REPLACE_WITH_YOUR_PREVIEW_D1_DATABASE_ID`
- database and bucket names if you use different names

Use separate D1 databases for production and preview. Sharing production data with preview deployments is not recommended.

## Secrets

No application secrets are required by the current code. If future integrations need secrets, store them with Wrangler secrets or the Cloudflare dashboard. Do not add them to TOML, `.env`, documentation, screenshots, or shell scripts.

The repository ignores `.env*` and `.dev.vars*`, except the deliberately tracked [`.env.example`](../.env.example). Copy it to `.dev.vars` for local development; no application secrets are required today, so it exists to give any future secret a documented home.

## Pilot-specific defaults

The following values are currently embedded in the application and should be reviewed before using it at another restaurant:

- `America/Lima` timezone;
- Peruvian sol formatting;
- table range;
- menu periods and operating-day selection;
- kitchen timing thresholds and polling intervals.

Changing these values may affect business behavior. Treat adaptation work as a reviewed configuration change, not as a search-and-replace operation.
