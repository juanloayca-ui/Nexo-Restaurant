# Briefing para otro agente — Nexo Restaurant

> **Nota:** este briefing se consolidó en [`HANDOFF.md`](HANDOFF.md), que es el documento
> de onboarding vigente y verificado contra el código. Se mantiene este archivo solo como
> puntero para no romper enlaces antiguos.

Si vas a continuar el desarrollo, lee **en este orden**:

1. [`README.md`](README.md) — el índice de la documentación, que mapea las guías en inglés
   y el material en español.
2. [`HANDOFF.md`](HANDOFF.md) — contexto del proyecto entero, arquitectura y estado real.
3. [`CONTRATO.md`](CONTRATO.md) — la fuente de verdad técnica: nombres de tabla, campos,
   formas de JSON, reglas de negocio y tokens de diseño.
4. [`deployment.md`](deployment.md) y [`configuration.md`](configuration.md) — despliegue
   en Cloudflare y adaptación a otro restaurante.

> **Verifica antes de creer a cualquier documento.** El estado real se comprueba en un minuto:
>
> ```
> npx.cmd wrangler d1 migrations list nexo_restaurant --remote
> npx.cmd wrangler pages deployment list --project-name nexo-restaurant
> ```
>
> Si un documento y el servidor no coinciden, **manda el servidor**.
