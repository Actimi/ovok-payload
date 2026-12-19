# ovok-payload

Ovok's content service: a multi-tenant Payload CMS and the control plane that provisions it, deployed behind ovok-core.

| Path | What it is |
|---|---|
| `apps/ovok-cms` | Payload 3 (npm `payload` and `@payloadcms/*`) on Postgres with the multi-tenant plugin. See its [README](apps/ovok-cms/README.md) and [API](apps/ovok-cms/docs/API.md). |
| `apps/ovok-control-plane` | Hono service that keeps the tenant registry and provisions CMS tenants. See its [API](apps/ovok-control-plane/docs/API.md). |
| `packages/ovok-contracts` | Shared headers, environments, cache keys and proxy routing. |
| `packages/eslint-config`, `packages/eslint-plugin` | The lint rules the root `eslint.config.js` uses. |
| `docs/ovok-docs` | Written guides published to `Actimi/ovok-docs` by `publish-ovok-docs.yml`. |

## Develop

```bash
pnpm install
docker compose up -d cms-postgres control-plane-postgres
pnpm build
pnpm lint
```

Tests: `pnpm --filter @ovok/contracts test`, `pnpm --filter @ovok/control-plane test`, and `pnpm --filter @actimi/ovok-cms test:int` (needs Postgres and `payload migrate` first).

## Deploy

`.github/workflows/ovok-ecr.yml` builds `apps/ovok-cms/Dockerfile` and `apps/ovok-control-plane/Dockerfile` from the repo root and pushes them to ECR.

This repository started as a fork of [Payload](https://github.com/payloadcms/payload) (MIT, see `LICENSE.md`).
