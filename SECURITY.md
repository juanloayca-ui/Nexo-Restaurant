# Security policy

## Supported versions

Nexo Restaurant is currently pre-1.0. Security fixes are applied to the latest commit on the default branch; older commits are not supported releases.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting feature for this repository. Do not open a public issue, discussion, or pull request containing exploit details, credentials, production URLs, or private restaurant data.

Include:

- affected route or component;
- impact and prerequisites;
- minimal reproduction steps;
- suggested mitigation, if known.

Maintainers should acknowledge a complete report, validate impact, prepare a fix privately when appropriate, and coordinate disclosure after affected deployments are protected.

## Current security limitation

The application does not yet implement authentication or role-based authorization. Operational deployments must be placed behind an access-control layer and must not rely on an undisclosed URL for protection.

## Secrets and private data

Never commit Cloudflare tokens, account IDs, database IDs, live URLs, `.env` files, `.dev.vars`, credentials, personal contact details, employee information, or real transaction data. Use fictional data in issues, tests, demos, and screenshots.
