import type { Payload } from 'payload'

import { REST_GET, REST_PUT } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { up as backfillTenantLocales } from '../src/migrations/20261219_000000_tenant_locales'
import config from '../src/payload.config'
import { createTestTenant, deleteTestTenant, hasDatabase, internalHeaders } from './helpers'

const ENVIRONMENT = 'dev'

const SWISS_LOCALES = {
  defaultLocale: 'de-CH',
  fallbackLocales: { 'de-CH': ['de'], 'fr-CH': ['fr', 'de'] },
  locales: ['de-CH', 'de', 'fr-CH', 'fr', 'en'],
}

describe.skipIf(!hasDatabase)('ovok-cms tenant locales', () => {
  let payload: Payload
  let tenantId: string
  let otherTenantId: string
  const createdReleaseNoteIDs: Array<number | string> = []

  const localesRequest = (method: 'GET' | 'PUT', headers: Record<string, string>, body?: unknown) =>
    new Request('http://localhost:3000/api/_ovok/locales', {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...headers, 'content-type': 'application/json' },
      method,
    })

  const callLocales = (method: 'GET' | 'PUT', headers: Record<string, string>, body?: unknown) => {
    const route = method === 'GET' ? REST_GET : REST_PUT
    return route(config)(localesRequest(method, headers, body), {
      params: Promise.resolve({ slug: ['_ovok', 'locales'] }),
    })
  }

  const asTenant = (tenant: string) => internalHeaders(tenant, ENVIRONMENT)

  const putLocales = (tenant: string, body: unknown) => callLocales('PUT', asTenant(tenant), body)

  const readTenant = (tenant: string) =>
    payload.findByID({ id: tenant, collection: 'tenants', overrideAccess: true })

  beforeAll(async () => {
    payload = await getPayload({ config })
    tenantId = await createTestTenant(payload, 'test-locales')
    otherTenantId = await createTestTenant(payload, 'test-locales-other')
  })

  afterEach(async () => {
    for (const id of createdReleaseNoteIDs) {
      await payload.delete({ id, collection: 'release-notes', overrideAccess: true })
    }
    createdReleaseNoteIDs.length = 0
  })

  afterAll(async () => {
    await deleteTestTenant(payload, tenantId)
    await deleteTestTenant(payload, otherTenantId)
    await payload.destroy()
  })

  it('gives a new tenant en only', async () => {
    const response = await callLocales('GET', asTenant(otherTenantId))

    expect(await response.json()).toEqual({
      defaultLocale: 'en',
      fallbackLocales: {},
      locales: ['en'],
    })
  })

  it('stores the caller tenant locales', async () => {
    const response = await putLocales(tenantId, SWISS_LOCALES)

    expect(await response.json()).toEqual(SWISS_LOCALES)
  })

  it('reads back what was stored', async () => {
    await putLocales(tenantId, SWISS_LOCALES)

    const response = await callLocales('GET', asTenant(tenantId))

    expect(await response.json()).toEqual(SWISS_LOCALES)
  })

  it('leaves every other tenant alone', async () => {
    await putLocales(tenantId, SWISS_LOCALES)

    expect((await readTenant(otherTenantId)).locales).toEqual(['en'])
  })

  it('refuses a default outside locales with 422', async () => {
    const response = await putLocales(tenantId, { ...SWISS_LOCALES, defaultLocale: 'it-CH' })

    expect(response.status).toBe(422)
  })

  it('names the problem in a refusal', async () => {
    const response = await putLocales(tenantId, { defaultLocale: 'en', locales: ['en', 'xx'] })
    const { errors } = (await response.json()) as { errors: Array<{ path: string }> }

    expect(errors[0]?.path).toBe('locales.1')
  })

  it('refuses a call without the internal key with 401', async () => {
    const { 'x-ovok-internal-key': _key, ...withoutKey } = asTenant(tenantId)

    const response = await callLocales('GET', withoutKey)

    expect(response.headers.get('WWW-Authenticate')).toBe('OvokInternal')
  })

  it('refuses a local-API write that leaves the default outside locales', async () => {
    const write = payload.update({
      id: otherTenantId,
      collection: 'tenants',
      data: { locales: ['de'] },
      overrideAccess: true,
    })

    await expect(write).rejects.toMatchObject({ status: 422 })
  })

  it('backfills en plus every locale a tenant holds content in', async () => {
    const releaseNote = await payload.create({
      collection: 'release-notes',
      data: {
        slug: `locales-backfill-${crypto.randomUUID()}`,
        environment: ENVIRONMENT,
        publishedAt: new Date().toISOString(),
        status: 'published',
        tenant: Number(otherTenantId),
        title: 'Neu',
      },
      locale: 'de',
      overrideAccess: true,
    })
    createdReleaseNoteIDs.push(releaseNote.id)
    await payload.update({
      id: releaseNote.id,
      collection: 'release-notes',
      data: { title: 'Nouveau' },
      locale: 'fr',
      overrideAccess: true,
    })

    await backfillTenantLocales({ db: payload.db.drizzle, payload, req: {} } as never)

    expect((await readTenant(otherTenantId)).locales).toEqual(['en', 'de', 'fr'])
  })
})
