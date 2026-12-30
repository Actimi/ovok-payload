import type { CollectionBeforeValidateHook, PayloadRequest, Where } from 'payload'

import { isCmsLocale, type TenantLocales } from '@ovok/contracts'
import { APIError } from 'payload'

import type { ContentItem, ContentType } from '../payload-types'

export type FieldDefinition = NonNullable<ContentType['fields']>[number]
type FieldType = FieldDefinition['type']
export type ItemData = Record<string, unknown>
export type RelationId = number | string

export type ItemDataIssue = { field: string; message: string }

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const isPresent = (value: unknown) => value !== undefined && value !== null && value !== ''

const isRelationId = (value: unknown): value is RelationId =>
  (typeof value === 'number' && Number.isInteger(value)) ||
  (typeof value === 'string' && value !== '')

type ValueRule = {
  describe: (field: FieldDefinition) => string
  isValid: (value: unknown, field: FieldDefinition) => boolean
}

const textRule: ValueRule = {
  describe: () => 'a string',
  isValid: (value) => typeof value === 'string',
}
const idRule: ValueRule = { describe: () => 'an id', isValid: isRelationId }

const VALUE_RULES: Record<FieldType, ValueRule> = {
  checkbox: { describe: () => 'true or false', isValid: (value) => typeof value === 'boolean' },
  date: {
    describe: () => 'an ISO 8601 date',
    isValid: (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)),
  },
  media: idRule,
  number: {
    describe: () => 'a number',
    isValid: (value) => typeof value === 'number' && Number.isFinite(value),
  },
  relationship: idRule,
  richtext: { describe: () => 'rich text (a JSON object)', isValid: isPlainObject },
  select: {
    describe: (field) => `one of ${(field.options ?? []).map(({ value }) => value).join(', ')}`,
    isValid: (value, field) => (field.options ?? []).some((option) => option.value === value),
  },
  text: textRule,
  textarea: textRule,
}

/** A localized field holds `{ locale: value }`; any other value is a bare one, read as the default locale. */
const isLocaleMap = (field: FieldDefinition, value: unknown): value is Record<string, unknown> =>
  Boolean(field.localized) &&
  isPlainObject(value) &&
  Object.keys(value).length > 0 &&
  Object.keys(value).every((key) => isCmsLocale(key))

/** Every single value a field holds: one per locale, one per list entry. */
const singleValuesOf = (field: FieldDefinition, raw: unknown): unknown[] => {
  const perLocale = isLocaleMap(field, raw) ? Object.values(raw) : [raw]
  return perLocale.filter(isPresent).flatMap((value) => (Array.isArray(value) ? value : [value]))
}

const valueIssues = (field: FieldDefinition, value: unknown, path: string): ItemDataIssue[] => {
  if (field.hasMany !== true) {
    return checkSingleValue(field, value, path)
  }
  if (!Array.isArray(value)) {
    return [{ field: path, message: `${path} must be a list.` }]
  }
  return value.flatMap((entry, index) => checkSingleValue(field, entry, `${path}.${index}`))
}

const checkSingleValue = (
  field: FieldDefinition,
  value: unknown,
  path: string,
): ItemDataIssue[] => {
  const rule = VALUE_RULES[field.type]
  return rule.isValid(value, field)
    ? []
    : [{ field: path, message: `${path} must be ${rule.describe(field)}.` }]
}

const localizedIssues = (
  field: FieldDefinition,
  values: Record<string, unknown>,
  tenantLocales: TenantLocales,
): ItemDataIssue[] => {
  const enabled = new Set<string>(tenantLocales.locales)
  const notEnabled = Object.keys(values)
    .filter((locale) => !enabled.has(locale))
    .map((locale) => ({
      field: `${field.key}.${locale}`,
      message: `${locale} is not one of this tenant's locales (${tenantLocales.locales.join(', ')}).`,
    }))
  const missingDefault =
    field.required && !isPresent(values[tenantLocales.defaultLocale])
      ? [
          {
            field: field.key,
            message: `${field.key} needs a ${tenantLocales.defaultLocale} value.`,
          },
        ]
      : []
  const perLocale = Object.entries(values)
    .filter(([, value]) => isPresent(value))
    .flatMap(([locale, value]) => valueIssues(field, value, `${field.key}.${locale}`))
  return [...notEnabled, ...missingDefault, ...perLocale]
}

const fieldIssues = (
  field: FieldDefinition,
  raw: unknown,
  tenantLocales: TenantLocales,
): ItemDataIssue[] => {
  if (!isPresent(raw)) {
    return field.required ? [{ field: field.key, message: `${field.key} is required.` }] : []
  }
  if (isLocaleMap(field, raw)) {
    return localizedIssues(field, raw, tenantLocales)
  }
  return valueIssues(field, raw, field.key)
}

/** What is wrong with an item's `data` against its content type's field definitions, without the database. */
export const findItemDataIssues = ({
  data,
  fields,
  tenantLocales,
}: {
  data: unknown
  fields: FieldDefinition[]
  tenantLocales: TenantLocales
}): ItemDataIssue[] => {
  if (!isPlainObject(data)) {
    return [{ field: 'data', message: 'data must be an object of field values.' }]
  }
  const declared = new Set(fields.map(({ key }) => key))
  const undeclared = Object.keys(data)
    .filter((key) => !declared.has(key))
    .map((key) => ({ field: key, message: `${key} is not a field of this content type.` }))
  return [
    ...undeclared,
    ...fields.flatMap((field) => fieldIssues(field, data[field.key], tenantLocales)),
  ]
}

export const idOf = (value: unknown): RelationId | undefined =>
  isPlainObject(value) ? (value.id as RelationId) : (value as RelationId | undefined)

type ItemContext = {
  contentTypeId: RelationId
  data: ItemData
  fields: FieldDefinition[]
  itemId?: RelationId
  req: PayloadRequest
  tenantId: RelationId
}

/** What is wrong with a reference field's ids, given the ones that name a target in the tenant. */
export const referenceIssuesFor = (
  field: FieldDefinition,
  ids: RelationId[],
  foundIds: ReadonlySet<string>,
): ItemDataIssue[] => {
  if (ids.length > 0 && field.type === 'relationship' && !field.relationTo) {
    return [{ field: field.key, message: `${field.key} has no relationTo in its content type.` }]
  }
  return ids
    .filter((id) => !foundIds.has(String(id)))
    .map((id) => ({
      field: field.key,
      message: `${field.key} points at ${id}, which this tenant has no ${field.type === 'media' ? 'media' : `${field.relationTo} item`} for.`,
    }))
}

export const referenceIdsOf = (field: FieldDefinition, data: ItemData): RelationId[] =>
  singleValuesOf(field, data[field.key]).filter(isRelationId)

const referenceTargetWhere = (field: FieldDefinition): undefined | Where =>
  field.type === 'relationship' ? { 'contentType.slug': { equals: field.relationTo } } : undefined

/** The ids among `ids` that name something this reference field may point at in the tenant, in one query. */
export const findReferenceTargets = async ({
  field,
  ids,
  req,
  tenantId,
}: {
  field: FieldDefinition
  ids: RelationId[]
  req: PayloadRequest
  tenantId: RelationId
}): Promise<Set<string>> => {
  // Every target is a Postgres serial row, so an id that is not an integer names nothing.
  const queryableIds = ids.filter((id) => Number.isSafeInteger(Number(id)))
  if (queryableIds.length === 0 || (field.type === 'relationship' && !field.relationTo)) {
    return new Set()
  }
  const targetWhere = referenceTargetWhere(field)
  const { docs } = await req.payload.find({
    collection: field.type === 'media' ? 'media' : 'content-items',
    depth: 0,
    limit: queryableIds.length,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { id: { in: queryableIds } },
        { tenant: { equals: tenantId } },
        ...(targetWhere ? [targetWhere] : []),
      ],
    },
  })
  return new Set(docs.map(({ id }) => String(id)))
}

const referenceIssues = async (
  context: ItemContext,
  field: FieldDefinition,
): Promise<ItemDataIssue[]> => {
  const ids = referenceIdsOf(field, context.data)
  const foundIds = await findReferenceTargets({
    field,
    ids,
    req: context.req,
    tenantId: context.tenantId,
  })
  return referenceIssuesFor(field, ids, foundIds)
}

const uniqueIssues = async (
  context: ItemContext,
  field: FieldDefinition,
): Promise<ItemDataIssue[]> => {
  const value = context.data[field.key]
  if (!isPresent(value) || isPlainObject(value) || Array.isArray(value)) {
    return []
  }
  // Payload refuses many characters in JSON query values, so this one compare is parameterised SQL.
  const { rows } = await context.req.payload.db.pool.query<{ taken: boolean }>(
    `SELECT EXISTS (
      SELECT 1 FROM "content_items"
      WHERE "content_type_id" = $1 AND "data" -> $2 = $3::jsonb AND "id" IS DISTINCT FROM $4
    ) AS "taken"`,
    [context.contentTypeId, field.key, JSON.stringify(value), context.itemId ?? null],
  )
  return rows[0]?.taken
    ? [
        {
          field: field.key,
          message: `${field.key} must be unique: another item already has ${String(value)}.`,
        },
      ]
    : []
}

export const REFERENCE_TYPES: ReadonlySet<FieldType> = new Set(['media', 'relationship'])

const databaseIssues = async (context: ItemContext): Promise<ItemDataIssue[]> => {
  const checks = context.fields.flatMap((field) => [
    ...(REFERENCE_TYPES.has(field.type) ? [referenceIssues(context, field)] : []),
    ...(field.unique ? [uniqueIssues(context, field)] : []),
  ])
  return (await Promise.all(checks)).flat()
}

const refuse = (issues: ItemDataIssue[]): never => {
  throw new APIError(issues.map(({ message }) => message).join(' '), 422, { errors: issues }, true)
}

export const findTenantLocales = async (
  req: PayloadRequest,
  tenantId: RelationId,
): Promise<TenantLocales> => {
  const tenant = await req.payload.findByID({
    id: tenantId,
    collection: 'tenants',
    depth: 0,
    overrideAccess: true,
    req,
  })
  return {
    defaultLocale: tenant.defaultLocale as TenantLocales['defaultLocale'],
    fallbackLocales: (tenant.fallbackLocales ?? {}) as TenantLocales['fallbackLocales'],
    locales: tenant.locales as TenantLocales['locales'],
  }
}

/**
 * Checks an item's `data` against its content type on every create and update: no undeclared keys,
 * required fields present, each value of its declared type, references to this tenant's targets,
 * unique values unique within the type, and a localized field's locales among the tenant's.
 */
export const validateContentItemData: CollectionBeforeValidateHook<ContentItem> = async ({
  data,
  originalDoc,
  req,
}) => {
  if (data?.data === undefined && data?.contentType === undefined) {
    return data
  }
  const contentTypeId = idOf(data.contentType ?? originalDoc?.contentType)
  const tenantId = idOf(data.tenant ?? originalDoc?.tenant)
  if (contentTypeId === undefined || tenantId === undefined) {
    return data
  }
  const contentType = await req.payload.findByID({
    id: contentTypeId,
    collection: 'content-types',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
  })
  if (!contentType || String(idOf(contentType.tenant)) !== String(tenantId)) {
    return refuse([{ field: 'contentType', message: `Content type ${contentTypeId} not found.` }])
  }
  const fields = contentType.fields ?? []
  const itemData = data.data ?? originalDoc?.data
  const shapeIssues = findItemDataIssues({
    data: itemData,
    fields,
    tenantLocales: await findTenantLocales(req, tenantId),
  })
  if (shapeIssues.length > 0) {
    return refuse(shapeIssues)
  }
  const context: ItemContext = {
    contentTypeId,
    data: itemData as ItemData,
    fields,
    itemId: originalDoc?.id,
    req,
    tenantId,
  }
  const storedIssues = await databaseIssues(context)
  if (storedIssues.length > 0) {
    return refuse(storedIssues)
  }
  return data
}
