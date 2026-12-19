import { describe, expect, it } from 'vitest'

import { findItemDataIssues } from '../src/hooks/validateContentItemData'

const tenantLocales = {
  defaultLocale: 'de-CH' as const,
  fallbackLocales: {},
  locales: ['de-CH' as const, 'fr-CH' as const, 'en' as const],
}

const fields = [
  { type: 'text' as const, key: 'headline', label: 'Headline', localized: true, required: true },
  { type: 'number' as const, key: 'priority', label: 'Priority' },
  { type: 'checkbox' as const, key: 'pinned', label: 'Pinned' },
  { type: 'date' as const, key: 'publishOn', label: 'Publish on' },
  { type: 'richtext' as const, key: 'body', label: 'Body' },
  {
    type: 'select' as const,
    hasMany: true,
    key: 'audience',
    label: 'Audience',
    options: [
      { label: 'Patients', value: 'patients' },
      { label: 'Clinicians', value: 'clinicians' },
    ],
  },
  { type: 'relationship' as const, key: 'related', label: 'Related', relationTo: 'faq' },
]

const valid = {
  audience: ['patients'],
  body: { root: { children: [] } },
  headline: { 'de-CH': 'Grüezi', 'fr-CH': 'Salut' },
  pinned: false,
  priority: 2,
  publishOn: '2026-12-19',
  related: 7,
}

const messagesFor = (data: unknown) =>
  findItemDataIssues({ data, fields, tenantLocales }).map(({ message }) => message)

describe('content item data against its content type', () => {
  it('takes data that matches every definition', () => {
    expect(messagesFor(valid)).toEqual([])
  })

  it('takes a bare value for a localized field', () => {
    expect(messagesFor({ ...valid, headline: 'Grüezi' })).toEqual([])
  })

  it('refuses data that is not an object', () => {
    expect(messagesFor(['headline'])).toEqual(['data must be an object of field values.'])
  })

  it('refuses an undeclared key', () => {
    expect(messagesFor({ ...valid, subtitle: 'x' })).toEqual([
      'subtitle is not a field of this content type.',
    ])
  })

  it('refuses a missing required field', () => {
    expect(messagesFor({ ...valid, headline: undefined })).toEqual(['headline is required.'])
  })

  it('refuses a localized required field without the default locale', () => {
    expect(messagesFor({ ...valid, headline: { 'fr-CH': 'Salut' } })).toEqual([
      'headline needs a de-CH value.',
    ])
  })

  it('refuses a locale the tenant has not enabled', () => {
    expect(messagesFor({ ...valid, headline: { 'de-CH': 'Grüezi', it: 'Ciao' } })).toEqual([
      "it is not one of this tenant's locales (de-CH, fr-CH, en).",
    ])
  })

  it('refuses a value of the wrong type in one locale', () => {
    expect(messagesFor({ ...valid, headline: { 'de-CH': 3 } })).toEqual([
      'headline.de-CH must be a string.',
    ])
  })

  it('refuses a number given as a string', () => {
    expect(messagesFor({ ...valid, priority: '2' })).toEqual(['priority must be a number.'])
  })

  it('refuses a checkbox that is not a boolean', () => {
    expect(messagesFor({ ...valid, pinned: 'yes' })).toEqual(['pinned must be true or false.'])
  })

  it('refuses a date that does not parse', () => {
    expect(messagesFor({ ...valid, publishOn: 'soon' })).toEqual([
      'publishOn must be an ISO 8601 date.',
    ])
  })

  it('refuses rich text that is not an object', () => {
    expect(messagesFor({ ...valid, body: '<p>hi</p>' })).toEqual([
      'body must be rich text (a JSON object).',
    ])
  })

  it('refuses a select value outside its options', () => {
    expect(messagesFor({ ...valid, audience: ['admins'] })).toEqual([
      'audience.0 must be one of patients, clinicians.',
    ])
  })

  it('refuses a single value for a hasMany field', () => {
    expect(messagesFor({ ...valid, audience: 'patients' })).toEqual(['audience must be a list.'])
  })

  it('refuses a list for a single relationship', () => {
    expect(messagesFor({ ...valid, related: [7] })).toEqual(['related must be an id.'])
  })
})
