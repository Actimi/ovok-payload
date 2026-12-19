# Locales & content collections — how to extend

## Current roster

Every ISO 639-1 language (183 two-letter codes such as `de`, `it`, `zh`) plus
the regional tags tenants need (`de-CH`, `fr-CH`, `it-CH`, `pt-BR`), with `en`
as the default and fallback target — defined once in
`packages/ovok-contracts/src/locales.ts` (`CMS_LOCALES`) and consumed by
`payload.config.ts`. Fields marked `localized: true` store one value per
locale; reads pick a locale via `?locale=` and fall back to the default when
a translation is missing. `?locale=all` returns every translation at once
(used by authoring UIs).

## Per-tenant locales

Each tenant enables a subset of the roster on its own document: `locales`,
`defaultLocale` and `fallbackLocales` (a chain per locale, e.g.
`{ "de-CH": ["de"] }`, then `defaultLocale`). `TenantLocalesSchema` in
`@ovok/contracts` checks them on every write. The proxy reads and replaces the
caller's own tenant's settings with `GET` / `PUT /api/_ovok/locales`; tenants
stay closed to REST and GraphQL writes.

## Add a locale (e.g. `it`)

Locale additions are **additive-only** — Postgres enum values can never be
removed, and applied migrations are never edited in place (Payload skips
already-applied migrations by name).

1. Add the code to `CMS_LOCALES` in `packages/ovok-contracts/src/locales.ts`
   and run `pnpm --filter @ovok/contracts build`.
2. Create a new migration (copy `20260807_000000_locales_fr_es.ts`):

   ```ts
   await db.execute(sql`ALTER TYPE "_locales" ADD VALUE IF NOT EXISTS 'it';`)
   ```

   `down()` stays a no-op — document why in the file.

3. Register it in `src/migrations/index.ts`.
4. Regenerate types: `pnpm --filter @actimi/ovok-cms generate:types`.
5. Extend `tests/localizedContent.int.spec.ts` (the per-locale round-trip
   test) with the new code.
6. Downstream: ovok-core validates locale _shape_ only (nothing to change);
   authoring UIs read the roster from `GET /api/_ovok/schema` →
   `localization.locales`.

## Add a content collection

There is **one registration point**: the `CONTENT_COLLECTIONS` array in
`src/payload.config.ts`. Multi-tenancy, environment scoping, and the
`(tenant, environment, slug)` / `(tenant, environment, status)` indexes all
derive from it — index eligibility comes from whether the collection defines
`slug` / `status` fields.

1. Create the collection with
   `collections/_shared/createLocalizedContentCollection.ts` (gives you
   authenticated-only access, `slug`, `status`, timestamps) and declare only
   the collection-specific fields.
2. Add it to `CONTENT_COLLECTIONS` in `payload.config.ts`.
3. Generate the migration for the new tables (see the workflow in
   `20260806_000000_release_notes_legal_pages.ts`: build the desired schema
   into a scratch DB with a dev push, `pg_dump`-diff against a
   migrations-built DB, write the delta as idempotent SQL) and register it.
4. Regenerate types, add an int spec covering tenant + environment isolation.
5. **Public delivery** serves it with no ovok-core change: every collection
   except `users` and `tenants` is public, so published documents serve from
   `GET /v1/public/cms/collections/<slug>/items[/<docSlug>]` with the API key or
   a signed-in session. If apps read it before sign-in, add it to ovok-core's
   `PAYLOAD_CMS_KEYLESS_COLLECTIONS` (unset, that is `legal-pages` and
   `translations`), which skips the API key for reads that name their tenant.

## `PAYLOAD_DB_PUSH`

In dev, Payload pushes schema changes straight to the database (drizzle
push). Set `PAYLOAD_DB_PUSH=false` to run against the migration-built schema
instead — the tests do this (see `tests/setup.ts` and CI) so migration gaps
can't hide behind push.
