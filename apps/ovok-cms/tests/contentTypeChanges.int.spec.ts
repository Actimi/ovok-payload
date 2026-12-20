import type { Payload } from 'payload'

import { getPayload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import config from '../src/payload.config'
import { createTestTenant, deleteTestTenant, hasDatabase, proxyReq } from './helpers'

const ENVIRONMENT = 'dev'

type Field = { key: string } & Record<string, unknown>

describe.skipIf(!hasDatabase)('ovok-cms content type changes against existing items', () => {
  let payload: Payload
  let tenantId: string
  let faqSlug: string
  let otherSlug: string
  const createdItemIDs: number[] = []
  const createdTypeIDs: number[] = []

  const asTenant = () => ({ req: proxyReq(tenantId, ENVIRONMENT) })

  const createType = async (fields: Field[]) => {
    const contentType = await payload.create({
      collection: 'content-types',
      data: {
        name: 'Type',
        slug: `type-${crypto.randomUUID()}`,
        fields,
        pluralName: 'Types',
      } as never,
      ...asTenant(),
    })
    createdTypeIDs.push(contentType.id)
    return contentType
  }

  const createItem = async (contentType: number, data: Record<string, unknown>) => {
    const item = await payload.create({
      collection: 'content-items',
      data: {
        slug: `item-${crypto.randomUUID()}`,
        contentType,
        data,
        status: 'draft',
        title: 'Item',
      },
      ...asTenant(),
    })
    createdItemIDs.push(item.id)
    return item
  }

  const updateFields = (id: number, fields: Field[]) =>
    payload.update({ id, collection: 'content-types', data: { fields } as never, ...asTenant() })

  /** A type with `fields` and one item per `data`, then an update to `nextFields`. */
  const change = async (fields: Field[], items: Record<string, unknown>[], nextFields: Field[]) => {
    const contentType = await createType(fields)
    const created = []
    for (const data of items) {
      created.push(await createItem(contentType.id, data))
    }
    return { created, update: () => updateFields(contentType.id, nextFields) }
  }

  const text = (key: string, extra: Record<string, unknown> = {}): Field => ({
    type: 'text',
    key,
    label: key,
    ...extra,
  })

  beforeAll(async () => {
    payload = await getPayload({ config })
    tenantId = await createTestTenant(payload, 'test-type-changes')
    faqSlug = (await createType([text('question')])).slug
    otherSlug = (await createType([text('question')])).slug
  })

  afterEach(async () => {
    for (const id of createdItemIDs) {
      await payload.delete({ id, collection: 'content-items', overrideAccess: true })
    }
    createdItemIDs.length = 0
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'content-types',
      overrideAccess: true,
      where: { id: { in: createdTypeIDs } },
    })
    await deleteTestTenant(payload, tenantId)
    await payload.destroy()
  })

  it('should refuse removing a field items hold values for, with the count and slugs', async () => {
    const { created, update } = await change(
      [text('title'), text('subtitle')],
      [{ subtitle: 'a' }, { subtitle: 'b' }, { title: 'only' }],
      [text('title')],
    )

    await expect(update()).rejects.toMatchObject({
      data: {
        errors: [{ count: 2, examples: [created[0].slug, created[1].slug], field: 'subtitle' }],
      },
      status: 422,
    })
  })

  it('should refuse making a field required while items lack it', async () => {
    const { update } = await change(
      [text('title')],
      [{}, { title: 'set' }],
      [text('title', { required: true })],
    )

    await expect(update()).rejects.toMatchObject({
      data: { errors: [{ count: 1, field: 'title' }] },
      status: 422,
    })
  })

  it('should refuse a type change the stored values do not fit', async () => {
    const { update } = await change(
      [text('rank')],
      [{ rank: 'first' }],
      [{ type: 'number', key: 'rank', label: 'rank' }],
    )

    await expect(update()).rejects.toMatchObject({
      data: { errors: [{ count: 1, field: 'rank' }] },
      status: 422,
    })
  })

  it('should refuse removing a select option items use', async () => {
    const select = (values: string[]): Field => ({
      type: 'select',
      key: 'audience',
      label: 'audience',
      options: values.map((value) => ({ label: value, value })),
    })
    const { update } = await change(
      [select(['patients', 'clinicians'])],
      [{ audience: 'clinicians' }, { audience: 'patients' }],
      [select(['patients'])],
    )

    await expect(update()).rejects.toMatchObject({
      data: { errors: [{ count: 1, field: 'audience' }] },
      status: 422,
    })
  })

  it('should refuse turning unique on while items share a value', async () => {
    const { update } = await change(
      [text('code')],
      [{ code: 'x' }, { code: 'x' }, { code: 'y' }],
      [text('code', { unique: true })],
    )

    await expect(update()).rejects.toMatchObject({
      data: { errors: [{ count: 2, field: 'code' }] },
      status: 422,
    })
  })

  it('should refuse a relationTo change while items point at the old target', async () => {
    const faq = await payload.find({
      collection: 'content-types',
      overrideAccess: true,
      where: { slug: { equals: faqSlug } },
    })
    const target = await createItem(faq.docs[0].id, { question: 'Why?' })
    const relation = (relationTo: string): Field => ({
      type: 'relationship',
      key: 'related',
      label: 'related',
      relationTo,
    })
    const { update } = await change(
      [relation(faqSlug)],
      [{ related: target.id }],
      [relation(otherSlug)],
    )

    await expect(update()).rejects.toMatchObject({
      data: { errors: [{ count: 1, field: 'related' }] },
      status: 422,
    })
  })

  it('should refuse toggling localized while items hold values', async () => {
    const { update } = await change(
      [text('headline')],
      [{ headline: 'Hello' }],
      [text('headline', { localized: true })],
    )

    await expect(update()).rejects.toMatchObject({
      data: { errors: [{ count: 1, field: 'headline' }] },
      status: 422,
    })
  })

  it('should pass adding an optional field and loosening a rule', async () => {
    const { update } = await change(
      [text('title', { required: true, unique: true })],
      [{ title: 'one' }, { title: 'two' }],
      [text('title'), text('subtitle')],
    )

    await expect(update()).resolves.toMatchObject({
      fields: [{ key: 'title' }, { key: 'subtitle' }],
    })
  })
})
