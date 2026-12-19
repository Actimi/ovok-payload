import type { Payload } from 'payload'

import { GRAPHQL_POST, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { OVOK_INTERNAL_KEY_HEADER } from '../src/access/ovokInternal'
import { provisionTenantEndpoint } from '../src/endpoints/provisionTenant'
import config from '../src/payload.config'
import { createTestTenant, deleteTestTenant, hasDatabase, internalHeaders } from './helpers'

const ENVIRONMENT = 'dev'

describe.skipIf(!hasDatabase)('ovok-cms tenant and user writes', () => {
  let payload: Payload
  let projectTenantId: string
  const provisionedProjectIds: string[] = []

  const proxyRequest = (method: 'PATCH' | 'POST', path: string, body: unknown) =>
    new Request(`http://localhost:3000/api/${path}`, {
      body: JSON.stringify(body),
      headers: {
        ...internalHeaders(projectTenantId, ENVIRONMENT),
        'content-type': 'application/json',
      },
      method,
    })

  const restStatus = async (method: 'PATCH' | 'POST', slug: string[], body: unknown) => {
    const route = method === 'POST' ? REST_POST : REST_PATCH
    const response = await route(config)(proxyRequest(method, slug.join('/'), body), {
      params: Promise.resolve({ slug }),
    })
    return response.status
  }

  const graphqlStatus = async (query: string) => {
    const response = await GRAPHQL_POST(config)(proxyRequest('POST', 'graphql', { query }))
    const { errors } = (await response.json()) as {
      errors?: Array<{ extensions?: { statusCode?: number } }>
    }
    return errors?.[0]?.extensions?.statusCode
  }

  const provision = async (body: { active: boolean; medplumProjectId: string; slug: string }) => {
    provisionedProjectIds.push(body.medplumProjectId)
    const response = await provisionTenantEndpoint.handler({
      headers: new Headers({
        [OVOK_INTERNAL_KEY_HEADER]: process.env.PAYLOAD_INTERNAL_API_KEY ?? '',
      }),
      json: () => Promise.resolve(body),
      payload,
    } as never)
    return response.status
  }

  const uniqueSlug = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 13)}`

  beforeAll(async () => {
    payload = await getPayload({ config })
    projectTenantId = await createTestTenant(payload, 'test-tenant-writes')
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'tenants',
      overrideAccess: true,
      where: { medplumProjectId: { in: provisionedProjectIds } },
    })
    await deleteTestTenant(payload, projectTenantId)
    await payload.destroy()
  })

  it('refuses a proxy REST create of a tenant', async () => {
    const body = { slug: uniqueSlug('rest-create'), medplumProjectId: crypto.randomUUID() }

    expect(await restStatus('POST', ['tenants'], body)).toBe(403)
  })

  it('refuses a proxy REST update of a tenant', async () => {
    const body = { slug: uniqueSlug('rest-rename'), active: false }

    expect(await restStatus('PATCH', ['tenants', projectTenantId], body)).toBe(403)
  })

  it('refuses a proxy GraphQL createTenant', async () => {
    const query = `mutation { createTenant(data: { kind: project, slug: "${uniqueSlug('gql-create')}", medplumProjectId: "${crypto.randomUUID()}" }) { id } }`

    expect(await graphqlStatus(query)).toBe(403)
  })

  it('refuses a proxy GraphQL updateTenant', async () => {
    const query = `mutation { updateTenant(id: ${projectTenantId}, data: { active: false }) { id } }`

    expect(await graphqlStatus(query)).toBe(403)
  })

  it('refuses a proxy REST update of a tenant locales', async () => {
    const body = { defaultLocale: 'de-CH', locales: ['de-CH', 'en'] }

    expect(await restStatus('PATCH', ['tenants', projectTenantId], body)).toBe(403)
  })

  it('refuses a proxy GraphQL update of a tenant locales', async () => {
    const query = `mutation { updateTenant(id: ${projectTenantId}, data: { defaultLocale: "de-CH", locales: ["de-CH", "en"] }) { id } }`

    expect(await graphqlStatus(query)).toBe(403)
  })

  it('refuses a proxy REST create of a user', async () => {
    expect(await restStatus('POST', ['users'], { email: 'author@example.com' })).toBe(403)
  })

  it('lets the provision endpoint create a tenant', async () => {
    const body = {
      slug: uniqueSlug('provision'),
      active: true,
      medplumProjectId: crypto.randomUUID(),
    }

    expect(await provision(body)).toBe(201)
  })

  it('lets the provision endpoint update a tenant', async () => {
    const medplumProjectId = crypto.randomUUID()
    await provision({ slug: uniqueSlug('provision'), active: true, medplumProjectId })

    expect(
      await provision({ slug: uniqueSlug('provision'), active: false, medplumProjectId }),
    ).toBe(200)
  })
})
