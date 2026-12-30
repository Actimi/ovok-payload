import { z } from 'zod'

/**
 * Locale roster of the CMS (carehub-product-roadmap#895). Single source of
 * truth for ovok-cms's payload.config.ts localization block and any consumer
 * that needs to know which languages content can carry.
 *
 * Adding a locale is additive-only: extend this tuple AND ship an
 * `ALTER TYPE "_locales" ADD VALUE IF NOT EXISTS '<code>'` migration in
 * ovok-cms — see apps/ovok-cms/docs/LOCALES.md for the full recipe.
 */
// Every ISO 639-1 language, then the regional BCP 47 tags a tenant has needed. The first six keep
// their original order (shipped before the full roster); the rest are alphabetical.
export const CMS_LOCALES = [
  'de',
  'en',
  'fr',
  'es',
  'ru',
  'ar',
  'aa',
  'ab',
  'ae',
  'af',
  'ak',
  'am',
  'an',
  'as',
  'av',
  'ay',
  'az',
  'ba',
  'be',
  'bg',
  'bi',
  'bm',
  'bn',
  'bo',
  'br',
  'bs',
  'ca',
  'ce',
  'ch',
  'co',
  'cr',
  'cs',
  'cu',
  'cv',
  'cy',
  'da',
  'dv',
  'dz',
  'ee',
  'el',
  'eo',
  'et',
  'eu',
  'fa',
  'ff',
  'fi',
  'fj',
  'fo',
  'fy',
  'ga',
  'gd',
  'gl',
  'gn',
  'gu',
  'gv',
  'ha',
  'he',
  'hi',
  'ho',
  'hr',
  'ht',
  'hu',
  'hy',
  'hz',
  'ia',
  'id',
  'ie',
  'ig',
  'ii',
  'ik',
  'io',
  'is',
  'it',
  'iu',
  'ja',
  'jv',
  'ka',
  'kg',
  'ki',
  'kj',
  'kk',
  'kl',
  'km',
  'kn',
  'ko',
  'kr',
  'ks',
  'ku',
  'kv',
  'kw',
  'ky',
  'la',
  'lb',
  'lg',
  'li',
  'ln',
  'lo',
  'lt',
  'lu',
  'lv',
  'mg',
  'mh',
  'mi',
  'mk',
  'ml',
  'mn',
  'mr',
  'ms',
  'mt',
  'my',
  'na',
  'nb',
  'nd',
  'ne',
  'ng',
  'nl',
  'nn',
  'no',
  'nr',
  'nv',
  'ny',
  'oc',
  'oj',
  'om',
  'or',
  'os',
  'pa',
  'pi',
  'pl',
  'ps',
  'pt',
  'qu',
  'rm',
  'rn',
  'ro',
  'rw',
  'sa',
  'sc',
  'sd',
  'se',
  'sg',
  'si',
  'sk',
  'sl',
  'sm',
  'sn',
  'so',
  'sq',
  'sr',
  'ss',
  'st',
  'su',
  'sv',
  'sw',
  'ta',
  'te',
  'tg',
  'th',
  'ti',
  'tk',
  'tl',
  'tn',
  'to',
  'tr',
  'ts',
  'tt',
  'tw',
  'ty',
  'ug',
  'uk',
  'ur',
  'uz',
  've',
  'vi',
  'vo',
  'wa',
  'wo',
  'xh',
  'yi',
  'yo',
  'za',
  'zh',
  'zu',
  'de-CH',
  'fr-CH',
  'it-CH',
  'pt-BR',
] as const

export type CmsLocale = (typeof CMS_LOCALES)[number]

export const CmsLocaleSchema = z.enum(CMS_LOCALES)

export const DEFAULT_CMS_LOCALE: CmsLocale = 'en'

export const isCmsLocale = (value: null | string | undefined): value is CmsLocale =>
  CmsLocaleSchema.safeParse(value).success

const CmsLocaleListSchema = z.array(CmsLocaleSchema)

/** A tenant's own locales: which of CMS_LOCALES it enables, its default, and a fallback chain per locale. */
export const TenantLocalesSchema = z
  .object({
    defaultLocale: CmsLocaleSchema,
    fallbackLocales: z.record(CmsLocaleSchema, CmsLocaleListSchema).default({}),
    locales: CmsLocaleListSchema.min(1),
  })
  .strict()
  .superRefine((settings, ctx) => {
    const enabled = new Set<string>(settings.locales)
    const refuse = (message: string, path: Array<number | string>) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, message, path })

    if (enabled.size !== settings.locales.length) {
      refuse('locales lists a locale twice.', ['locales'])
    }
    if (!enabled.has(settings.defaultLocale)) {
      refuse(`defaultLocale ${settings.defaultLocale} is not in locales.`, ['defaultLocale'])
    }
    for (const [locale, chain] of Object.entries(settings.fallbackLocales)) {
      const steps = [locale, ...chain]
      const outsideLocales = steps.find((step) => !enabled.has(step))
      if (outsideLocales) {
        refuse(`Fallback for ${locale} names ${outsideLocales}, which is not in locales.`, [
          'fallbackLocales',
          locale,
        ])
      }
      if (new Set(steps).size !== steps.length) {
        refuse(`Fallback for ${locale} loops.`, ['fallbackLocales', locale])
      }
    }
  })

export type TenantLocales = z.infer<typeof TenantLocalesSchema>

export const DEFAULT_TENANT_LOCALES: TenantLocales = {
  defaultLocale: DEFAULT_CMS_LOCALE,
  fallbackLocales: {},
  locales: [DEFAULT_CMS_LOCALE],
}
