import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-postgres'

import { sql } from '@payloadcms/db-postgres'

const REGIONAL_LOCALES = ['de-CH', 'fr-CH', 'it-CH', 'pt-BR']

/**
 * Regional locales, and each tenant's own locale settings. A tenant starts with `en` plus every
 * locale it already holds localized content in, so nothing that delivers today stops. Idempotent
 * like the other migrations here: a rerun leaves alone a tenant whose locales were already set.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const locale of REGIONAL_LOCALES) {
    await db.execute(sql.raw(`ALTER TYPE "_locales" ADD VALUE IF NOT EXISTS '${locale}';`))
  }

  await db.execute(sql`
    ALTER TABLE "tenants"
      ADD COLUMN IF NOT EXISTS "locales" jsonb DEFAULT '["en"]'::jsonb,
      ADD COLUMN IF NOT EXISTS "default_locale" varchar DEFAULT 'en',
      ADD COLUMN IF NOT EXISTS "fallback_locales" jsonb DEFAULT '{}'::jsonb;

    CREATE TEMP TABLE "tenant_content_locales" ("tenant_id" integer, "locale" text);

    DO $$
    DECLARE localized record;
    BEGIN
      FOR localized IN
        SELECT locales_table.table_name AS locales_table, parent.table_name AS parent_table
        FROM information_schema.columns locales_table
        JOIN information_schema.columns parent
          ON parent.table_schema = locales_table.table_schema
          AND parent.table_name = left(locales_table.table_name, length(locales_table.table_name) - 8)
          AND parent.column_name = 'tenant_id'
        WHERE locales_table.table_schema = current_schema()
          AND locales_table.column_name = '_locale'
          AND locales_table.table_name LIKE '%\_locales'
      LOOP
        EXECUTE format(
          'INSERT INTO "tenant_content_locales" SELECT DISTINCT p."tenant_id", l."_locale"::text
             FROM %I l JOIN %I p ON p."id" = l."_parent_id" WHERE p."tenant_id" IS NOT NULL',
          localized.locales_table, localized.parent_table);
      END LOOP;
    END $$;

    UPDATE "tenants" SET "locales" = (
      SELECT jsonb_agg("locale" ORDER BY "locale" <> 'en', "locale")
      FROM (
        SELECT 'en' AS "locale"
        UNION
        SELECT "locale" FROM "tenant_content_locales" WHERE "tenant_id" = "tenants"."id"
      ) "held"
    )
    WHERE "locales" = '["en"]'::jsonb;

    DROP TABLE "tenant_content_locales";
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Postgres cannot remove enum values; the regional locales stay, unused.
  await db.execute(sql`
    ALTER TABLE "tenants"
      DROP COLUMN IF EXISTS "locales",
      DROP COLUMN IF EXISTS "default_locale",
      DROP COLUMN IF EXISTS "fallback_locales";
  `)
}
