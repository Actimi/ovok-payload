import * as migration_20250624_000000_initial from './20250624_000000_initial'
import * as migration_20250624_120000_add_environment from './20250624_120000_add_environment'
import * as migration_20250624_130000_legacy_upgrade from './20250624_130000_legacy_upgrade'
import * as migration_20250624_140000_locked_documents_rels from './20250624_140000_locked_documents_rels'
import * as migration_20260806_000000_release_notes_legal_pages from './20260806_000000_release_notes_legal_pages'
import * as migration_20260806_000100_preferences_rels_tenants from './20260806_000100_preferences_rels_tenants'
import * as migration_20260807_000000_locales_fr_es from './20260807_000000_locales_fr_es'
import * as migration_20261003_000000_translations from './20261003_000000_translations'
import * as migration_20261013_000000_locales_ru_ar from './20261013_000000_locales_ru_ar'
import * as migration_20261017_000000_posts_localized from './20261017_000000_posts_localized'
import * as migration_20261017_010000_locales_all_iso from './20261017_010000_locales_all_iso'
import * as migration_20261023_000000_system_tenant from './20261023_000000_system_tenant'
import * as migration_20261112_000000_banners from './20261112_000000_banners'
import * as migration_20261121_000000_content_types_public from './20261121_000000_content_types_public'
import * as migration_20261219_000000_tenant_locales from './20261219_000000_tenant_locales'

export const migrations = [
  {
    name: '20250624_000000_initial',
    down: migration_20250624_000000_initial.down,
    up: migration_20250624_000000_initial.up,
  },
  {
    name: '20250624_130000_legacy_upgrade',
    down: migration_20250624_130000_legacy_upgrade.down,
    up: migration_20250624_130000_legacy_upgrade.up,
  },
  {
    name: '20250624_120000_add_environment',
    down: migration_20250624_120000_add_environment.down,
    up: migration_20250624_120000_add_environment.up,
  },
  {
    name: '20250624_140000_locked_documents_rels',
    down: migration_20250624_140000_locked_documents_rels.down,
    up: migration_20250624_140000_locked_documents_rels.up,
  },
  {
    name: '20260806_000000_release_notes_legal_pages',
    down: migration_20260806_000000_release_notes_legal_pages.down,
    up: migration_20260806_000000_release_notes_legal_pages.up,
  },
  {
    name: '20260806_000100_preferences_rels_tenants',
    down: migration_20260806_000100_preferences_rels_tenants.down,
    up: migration_20260806_000100_preferences_rels_tenants.up,
  },
  {
    name: '20260807_000000_locales_fr_es',
    down: migration_20260807_000000_locales_fr_es.down,
    up: migration_20260807_000000_locales_fr_es.up,
  },
  {
    name: '20261003_000000_translations',
    down: migration_20261003_000000_translations.down,
    up: migration_20261003_000000_translations.up,
  },
  {
    name: '20261013_000000_locales_ru_ar',
    down: migration_20261013_000000_locales_ru_ar.down,
    up: migration_20261013_000000_locales_ru_ar.up,
  },
  {
    name: '20261017_000000_posts_localized',
    down: migration_20261017_000000_posts_localized.down,
    up: migration_20261017_000000_posts_localized.up,
  },
  {
    name: '20261017_010000_locales_all_iso',
    down: migration_20261017_010000_locales_all_iso.down,
    up: migration_20261017_010000_locales_all_iso.up,
  },
  {
    name: '20261023_000000_system_tenant',
    down: migration_20261023_000000_system_tenant.down,
    up: migration_20261023_000000_system_tenant.up,
  },
  {
    name: '20261112_000000_banners',
    down: migration_20261112_000000_banners.down,
    up: migration_20261112_000000_banners.up,
  },
  {
    name: '20261121_000000_content_types_public',
    down: migration_20261121_000000_content_types_public.down,
    up: migration_20261121_000000_content_types_public.up,
  },
  {
    name: '20261219_000000_tenant_locales',
    down: migration_20261219_000000_tenant_locales.down,
    up: migration_20261219_000000_tenant_locales.up,
  },
]
