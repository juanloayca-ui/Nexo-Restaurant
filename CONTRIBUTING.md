# Contributing to Nexo Restaurant

Thank you for considering a contribution. By participating, you agree to uphold our [Code of Conduct](CODE_OF_CONDUCT.md).

## Before starting

- Search existing issues and pull requests.
- Open an issue before large features, schema changes, or architectural changes.
- Do not include real restaurant data, credentials, infrastructure identifiers, personal information, or production screenshots.
- Keep product behavior generic. Pilot-specific decisions belong in a documented configuration or sanitized case study.
- Read the relevant section of [`docs/CONTRATO.md`](docs/CONTRATO.md) before changing contracted behaviour. It is the source of truth for the schema, API contracts, business rules and design tokens. Start from the [documentation index](docs/README.md) if you are new.

## Local setup

```bash
npm install
cp wrangler.example.toml wrangler.toml
npm run db:migrate:local
npm run dev
```

PowerShell users can copy the configuration with `Copy-Item wrangler.example.toml wrangler.toml`.

## Pull requests

1. Keep the change focused.
2. Explain the problem, approach, and user-visible effect.
3. Add or update documentation when behavior or configuration changes.
4. Run `npm run check` and `npm run build`.
5. Confirm that `git diff --check` passes.
6. Confirm that no secrets or private data are present.

Schema changes must be forward-only migrations. Do not edit an already released migration unless the project explicitly agrees to reset the pre-release history.

## Language and accessibility

The current interface is Spanish. Public technical documentation may be English. User-facing changes should remain understandable under time pressure and should preserve keyboard, touch, contrast, and reduced-motion behavior.

## Security

Do not report vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contribution is licensed under Apache-2.0.
