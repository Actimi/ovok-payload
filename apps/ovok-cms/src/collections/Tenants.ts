import type { CollectionBeforeValidateHook, CollectionConfig } from 'payload'

import { DEFAULT_TENANT_LOCALES, type TenantLocales, TenantLocalesSchema } from '@ovok/contracts'
import { APIError } from 'payload'

import { ovokInternalStrategy } from '../access/ovokInternal'

const LOCALE_SETTING_KEYS = ['defaultLocale', 'fallbackLocales', 'locales'] as const

const pickLocaleSettings = (doc: Record<string, unknown> | undefined): Partial<TenantLocales> =>
  Object.fromEntries(
    LOCALE_SETTING_KEYS.filter((key) => doc?.[key] != null).map((key) => [key, doc?.[key]]),
  )

/** The settings a write leaves the tenant with, so a partial update is checked against the rest. */
export const assertTenantLocales: CollectionBeforeValidateHook = ({ data, originalDoc }) => {
  const settings = {
    ...DEFAULT_TENANT_LOCALES,
    ...pickLocaleSettings(originalDoc),
    ...pickLocaleSettings(data),
  }
  const parsed = TenantLocalesSchema.safeParse(settings)
  if (!parsed.success) {
    const messages = parsed.error.issues.map((issue) => issue.message)
    throw new APIError(messages.join(' '), 422, null, true)
  }
  return data
}

export const Tenants: CollectionConfig = {
  slug: 'tenants',
  // Only _ovok/tenants/provision writes tenants, in SQL behind the internal key.
  access: {
    create: () => false,
    delete: () => false,
    read: () => true,
    update: () => false,
  },
  admin: {
    useAsTitle: 'slug',
  },
  auth: {
    disableLocalStrategy: true,
    strategies: [ovokInternalStrategy],
  },
  fields: [
    {
      name: 'kind',
      type: 'select',
      admin: {
        description: 'project: a Medplum project. system: the one tenant holding platform records.',
      },
      defaultValue: 'project',
      index: true,
      options: ['project', 'system'],
      required: true,
    },
    {
      name: 'medplumProjectId',
      type: 'text',
      admin: { description: 'The Medplum top-level Project UUID. Identifies a project tenant.' },
      index: true,
      unique: true,
      validate: (
        value: null | string | undefined,
        { siblingData }: { siblingData: { kind?: string } },
      ) =>
        siblingData?.kind === 'system' ||
        Boolean(value) ||
        'A project tenant needs its medplumProjectId.',
    },
    {
      name: 'slug',
      type: 'text',
      admin: { description: 'Human-readable code from src/tenant-code (Ovok backend).' },
      required: true,
      unique: true,
    },
    {
      name: 'active',
      type: 'checkbox',
      admin: { description: 'False when the project has disabled the CMS setting.' },
      defaultValue: true,
    },
    {
      name: 'locales',
      type: 'json',
      admin: { description: 'The locales this tenant enables, each one of CMS_LOCALES.' },
      defaultValue: DEFAULT_TENANT_LOCALES.locales,
    },
    {
      name: 'defaultLocale',
      type: 'text',
      admin: { description: 'The locale delivery uses when a request names none. One of locales.' },
      defaultValue: DEFAULT_TENANT_LOCALES.defaultLocale,
    },
    {
      name: 'fallbackLocales',
      type: 'json',
      admin: {
        description:
          'Per locale, the locales to try in order when it has no value, e.g. { "de-CH": ["de"] }. Then defaultLocale.',
      },
      defaultValue: DEFAULT_TENANT_LOCALES.fallbackLocales,
    },
  ],
  hooks: {
    beforeValidate: [assertTenantLocales],
  },
  timestamps: true,
}
