import type { CollectionSlug, Payload } from 'payload'

import { REST_POST } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '../src/payload.config'
import { createTestTenant, deleteTestTenant, hasDatabase, internalHeaders } from './helpers'

const ENVIRONMENT = 'dev'

describe.skipIf(!hasDatabase)('ovok-cms tenant assignment on create', () => {
  let payload: Payload
  let headerTenantId: string
  let otherTenantId: string
  const createdDocuments: Array<{ collection: CollectionSlug; id: number | string }> = []

  /** POSTs through Payload's REST route the way the Ovok proxy does, with the proxy's headers for `headerTenantId`. */
  const createAsProxy = async (collection: CollectionSlug, body: Blob): Promise<{ tenant: unknown }> => {
    const request = new Request(`http://localhost:3000/api/${collection}?depth=0`, {
      body,
      headers: {
        ...internalHeaders(headerTenantId, ENVIRONMENT),
        'content-length': String(body.size),
        'content-type': body.type,
      },
      method: 'POST',
    })
    const response = await REST_POST(config)(request, { params: Promise.resolve({ slug: [collection] }) })
    const { doc } = await response.json()
    createdDocuments.push({ id: doc.id, collection })
    return doc
  }

  beforeAll(async () => {
    payload = await getPayload({ config })
    headerTenantId = await createTestTenant(payload, 'test-header-tenant')
    otherTenantId = await createTestTenant(payload, 'test-other-tenant')
  })

  afterAll(async () => {
    for (const { id, collection } of createdDocuments) {
      await payload.delete({ id, collection, overrideAccess: true })
    }
    await deleteTestTenant(payload, headerTenantId)
    await deleteTestTenant(payload, otherTenantId)
    await payload.destroy()
  })

  it('keeps a JSON create in the header tenant when the body names another', async () => {
    const body = {
      name: 'Landing',
      slug: `landing-${crypto.randomUUID()}`,
      fields: [],
      pluralName: 'Landings',
      tenant: otherTenantId,
    }

    const contentType = await createAsProxy(
      'content-types',
      new Blob([JSON.stringify(body)], { type: 'application/json' }),
    )

    expect(String(contentType.tenant)).toBe(headerTenantId)
  })

  it('keeps a multipart upload in the header tenant when _payload names another', async () => {
    const form = new FormData()
    form.append('file', new File(['tenant isolation'], 'tenant-isolation.txt', { type: 'text/plain' }))
    form.append('_payload', JSON.stringify({ alt: 'tenant isolation', tenant: otherTenantId }))

    const media = await createAsProxy('media', await new Response(form).blob())

    expect(String(media.tenant)).toBe(headerTenantId)
  })
})
