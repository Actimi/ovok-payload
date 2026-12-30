import type { Payload } from 'payload'

import { getPayload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import config from '../src/payload.config'
import { createTestTenant, deleteTestTenant, hasDatabase, proxyReq } from './helpers'

const ENVIRONMENT = 'dev'

describe.skipIf(!hasDatabase)('ovok-cms typed content items', () => {
  let payload: Payload
  let tenantId: string
  let otherTenantId: string
  let faqTypeId: number
  let articleTypeId: number
  let otherFaqTypeId: number
  let faqId: number
  let otherFaqId: number
  const createdItemIDs: number[] = []

  const asTenant = (tenant: string) => ({ req: proxyReq(tenant, ENVIRONMENT) })

  const createType = async (tenant: string, slug: string, fields: unknown[]) => {
    const contentType = await payload.create({
      collection: 'content-types',
      data: {
        name: slug,
        slug: `${slug}-${crypto.randomUUID()}`,
        fields,
        pluralName: slug,
      } as never,
      ...asTenant(tenant),
    })
    return contentType.id
  }

  const createItem = async (tenant: string, contentType: number, data: Record<string, unknown>) => {
    const item = await payload.create({
      collection: 'content-items',
      data: { contentType, data, status: 'draft', title: 'Item' },
      ...asTenant(tenant),
    })
    createdItemIDs.push(item.id)
    return item
  }

  const article = (data: Record<string, unknown>) =>
    createItem(tenantId, articleTypeId, { headline: { 'de-CH': 'Grüezi' }, ...data })

  beforeAll(async () => {
    payload = await getPayload({ config })
    tenantId = await createTestTenant(payload, 'test-items')
    otherTenantId = await createTestTenant(payload, 'test-items-other')
    await payload.update({
      id: tenantId,
      collection: 'tenants',
      data: { defaultLocale: 'de-CH', locales: ['de-CH', 'fr-CH', 'en'] },
      overrideAccess: true,
    })
    const faqFields = [
      { type: 'text', key: 'question', label: 'Question', required: true, unique: true },
    ]
    faqTypeId = await createType(tenantId, 'faq', faqFields)
    otherFaqTypeId = await createType(otherTenantId, 'faq', faqFields)
    const faqSlug = (
      await payload.findByID({ id: faqTypeId, collection: 'content-types', overrideAccess: true })
    ).slug
    articleTypeId = await createType(tenantId, 'article', [
      { type: 'text', key: 'headline', label: 'Headline', localized: true, required: true },
      { type: 'relationship', key: 'related', label: 'Related', relationTo: faqSlug },
      { type: 'media', key: 'image', label: 'Image' },
    ])
    faqId = (
      await payload.create({
        collection: 'content-items',
        data: {
          contentType: faqTypeId,
          data: { question: 'Seeded?' },
          status: 'draft',
          title: 'FAQ',
        },
        ...asTenant(tenantId),
      })
    ).id
    otherFaqId = (
      await payload.create({
        collection: 'content-items',
        data: {
          contentType: otherFaqTypeId,
          data: { question: 'Seeded?' },
          status: 'draft',
          title: 'FAQ',
        },
        ...asTenant(otherTenantId),
      })
    ).id
  })

  afterEach(async () => {
    for (const id of createdItemIDs) {
      await payload.delete({ id, collection: 'content-items', overrideAccess: true })
    }
    createdItemIDs.length = 0
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'content-items',
      overrideAccess: true,
      where: { id: { in: [faqId, otherFaqId] } },
    })
    await payload.delete({
      collection: 'content-types',
      overrideAccess: true,
      where: { id: { in: [faqTypeId, articleTypeId, otherFaqTypeId] } },
    })
    await deleteTestTenant(payload, tenantId)
    await deleteTestTenant(payload, otherTenantId)
    await payload.destroy()
  })

  it('stores a localized value per locale', async () => {
    const item = await article({
      headline: { 'de-CH': 'Grüezi', 'fr-CH': 'Salut' },
      related: faqId,
    })

    expect(item.data).toEqual({ headline: { 'de-CH': 'Grüezi', 'fr-CH': 'Salut' }, related: faqId })
  })

  it('refuses a locale the tenant has not enabled', async () => {
    await expect(article({ headline: { 'de-CH': 'Grüezi', it: 'Ciao' } })).rejects.toMatchObject({
      status: 422,
    })
  })

  it('refuses a duplicate unique value in the same type', async () => {
    await expect(createItem(tenantId, faqTypeId, { question: 'Seeded?' })).rejects.toMatchObject({
      status: 422,
    })
  })

  it('lets an item keep its own unique value on update', async () => {
    const updated = await payload.update({
      id: faqId,
      collection: 'content-items',
      data: { data: { question: 'Seeded?' } },
      ...asTenant(tenantId),
    })

    expect(updated.data).toEqual({ question: 'Seeded?' })
  })

  it('refuses a relation to another tenant item', async () => {
    await expect(article({ related: otherFaqId })).rejects.toMatchObject({ status: 422 })
  })

  it('refuses a relation to an item of another type', async () => {
    const other = await article({})

    await expect(article({ related: other.id })).rejects.toMatchObject({ status: 422 })
  })

  it('refuses a media id this tenant does not hold', async () => {
    await expect(article({ image: 999_999_999 })).rejects.toMatchObject({ status: 422 })
  })

  it('refuses another tenant content type', async () => {
    await expect(createItem(tenantId, otherFaqTypeId, { question: 'Mine?' })).rejects.toMatchObject(
      {
        status: 422,
      },
    )
  })

  it('passes an update that leaves data and type alone', async () => {
    const item = await article({})

    const updated = await payload.update({
      id: item.id,
      collection: 'content-items',
      data: { status: 'published' },
      ...asTenant(tenantId),
    })

    expect(updated.status).toBe('published')
  })
})
