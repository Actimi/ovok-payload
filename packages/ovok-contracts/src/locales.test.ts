import { describe, expect, it } from 'vitest'

import { TenantLocalesSchema } from './locales.js'

const swiss = {
  defaultLocale: 'de-CH',
  fallbackLocales: { 'de-CH': ['de', 'en'], 'fr-CH': ['fr'] },
  locales: ['de-CH', 'de', 'fr-CH', 'fr', 'en'],
}

const issuesOf = (settings: unknown) =>
  TenantLocalesSchema.safeParse(settings).error?.issues.map((issue) => issue.message) ?? []

describe('TenantLocalesSchema', () => {
  it('takes regional tags with a fallback chain', () => {
    expect(TenantLocalesSchema.safeParse(swiss).success).toBe(true)
  })

  it('defaults to no fallback chains', () => {
    expect(
      TenantLocalesSchema.parse({ defaultLocale: 'en', locales: ['en'] }).fallbackLocales,
    ).toEqual({})
  })

  it('refuses a code outside CMS_LOCALES', () => {
    expect(TenantLocalesSchema.safeParse({ ...swiss, locales: ['de-AT'] }).success).toBe(false)
  })

  it('refuses no locales', () => {
    expect(TenantLocalesSchema.safeParse({ ...swiss, locales: [] }).success).toBe(false)
  })

  it('refuses a locale listed twice', () => {
    expect(issuesOf({ ...swiss, locales: [...swiss.locales, 'en'] })).toContain(
      'locales lists a locale twice.',
    )
  })

  it('refuses a default outside locales', () => {
    expect(issuesOf({ ...swiss, defaultLocale: 'it-CH' })).toContain(
      'defaultLocale it-CH is not in locales.',
    )
  })

  it('refuses a chain naming a locale outside locales', () => {
    expect(issuesOf({ ...swiss, fallbackLocales: { 'de-CH': ['it'] } })).toContain(
      'Fallback for de-CH names it, which is not in locales.',
    )
  })

  it('refuses a chain for a locale outside locales', () => {
    expect(issuesOf({ ...swiss, fallbackLocales: { 'it-CH': ['en'] } })).toContain(
      'Fallback for it-CH names it-CH, which is not in locales.',
    )
  })

  it('refuses a chain that loops back to its locale', () => {
    expect(issuesOf({ ...swiss, fallbackLocales: { 'de-CH': ['de', 'de-CH'] } })).toContain(
      'Fallback for de-CH loops.',
    )
  })

  it('refuses unknown keys', () => {
    expect(TenantLocalesSchema.safeParse({ ...swiss, fallback: true }).success).toBe(false)
  })
})
