# CLAUDE.md

Ovok's content service. Read `README.md` for the layout.

## Shape

- `apps/ovok-cms`: Payload 3 from npm (`payload` and `@payloadcms/*` pinned to one version), Next.js, Postgres, multi-tenant plugin. No admin UI; ovok-core proxies `/v1/content/*` to it.
- `apps/ovok-control-plane`: Hono + Drizzle service for the tenant registry and CMS provisioning.
- `packages/ovok-contracts`: shared contracts both apps import (`@ovok/contracts`).
- `packages/eslint-config`, `packages/eslint-plugin`: lint rules for the root `eslint.config.js`.
- There is no Payload source here: change Payload behaviour from `apps/ovok-cms`, never by vendoring upstream code.

## Commands

- `pnpm install`, then `pnpm build` and `pnpm lint`.
- `pnpm --filter @ovok/contracts test`, `pnpm --filter @ovok/control-plane test`.
- `pnpm --filter @actimi/ovok-cms payload migrate`, then `pnpm --filter @actimi/ovok-cms test:int` (needs Postgres; `docker compose up -d cms-postgres`).
- Docker images build from the repo root: `docker build -f apps/ovok-cms/Dockerfile .` (same for the control plane).

## Conventions

- Function arguments as one object; `import type` for types; booleans start with `is`/`has`/`can`/`should`.
- Payload operations in endpoints pass `user` and `overrideAccess: false`.
- Logger: `payload.logger.error({ msg, err })`.
- Tests clean up every record they create.
- Conventional Commit titles; scopes are the app or package (`ovok-cms`, `control-plane`, `contracts`) or `ci`.
