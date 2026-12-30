import type { Endpoint, PayloadRequest } from 'payload'

import { type TenantLocales, TenantLocalesSchema } from '@ovok/contracts'

import type { Tenant } from '../payload-types'

const LOCALES_PATH = '/_ovok/locales'

const callerTenantId = (req: PayloadRequest): number | string | undefined =>
  (req.user as { tenants?: Array<{ tenant?: number | string }> } | null)?.tenants?.[0]?.tenant

const unauthorized = () =>
  Response.json(
    { errors: [{ message: 'The internal key and tenant header are required.' }] },
    { headers: { 'WWW-Authenticate': 'OvokInternal' }, status: 401 },
  )

const toLocales = (tenant: Tenant): TenantLocales =>
  TenantLocalesSchema.parse({
    defaultLocale: tenant.defaultLocale,
    fallbackLocales: tenant.fallbackLocales ?? {},
    locales: tenant.locales,
  })

const findCallerTenant = (req: PayloadRequest, tenantId: number | string) =>
  req.payload.findByID({
    id: tenantId,
    collection: 'tenants',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
  })

const readJsonBody = async (req: PayloadRequest): Promise<{ body?: unknown }> => {
  try {
    return { body: await req.json?.() }
  } catch {
    return {}
  }
}

/** The caller's own tenant's locales, from the proxy's tenant header. */
export const getLocalesEndpoint: Endpoint = {
  handler: async (req) => {
    const tenantId = callerTenantId(req)
    if (tenantId === undefined) {
      return unauthorized()
    }
    const tenant = await findCallerTenant(req, tenantId)
    if (!tenant) {
      return Response.json({ errors: [{ message: 'Tenant not found.' }] }, { status: 404 })
    }
    return Response.json(toLocales(tenant))
  },
  method: 'get',
  path: LOCALES_PATH,
}

/** Replaces the caller's own tenant's locales. Tenants are closed to REST and GraphQL writes. */
export const putLocalesEndpoint: Endpoint = {
  handler: async (req) => {
    const tenantId = callerTenantId(req)
    if (tenantId === undefined) {
      return unauthorized()
    }
    const { body } = await readJsonBody(req)
    if (body === undefined) {
      return Response.json({ errors: [{ message: 'Invalid JSON body.' }] }, { status: 400 })
    }
    const parsed = TenantLocalesSchema.safeParse(body)
    if (!parsed.success) {
      const errors = parsed.error.issues.map(({ message, path }) => ({
        message,
        path: path.join('.'),
      }))
      return Response.json({ errors }, { status: 422 })
    }
    if (!(await findCallerTenant(req, tenantId))) {
      return Response.json({ errors: [{ message: 'Tenant not found.' }] }, { status: 404 })
    }
    const tenant = await req.payload.update({
      id: tenantId,
      collection: 'tenants',
      data: parsed.data,
      depth: 0,
      overrideAccess: true,
    })
    req.payload.logger.info({
      defaultLocale: parsed.data.defaultLocale,
      locales: parsed.data.locales,
      msg: 'Tenant locales updated',
      tenantId,
    })
    return Response.json(toLocales(tenant))
  },
  method: 'put',
  path: LOCALES_PATH,
}
