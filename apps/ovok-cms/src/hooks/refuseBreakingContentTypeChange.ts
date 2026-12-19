import type { TenantLocales } from '@ovok/contracts'
import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'

import { APIError } from 'payload'

import type { ContentItem, ContentType } from '../payload-types'
import type {
  FieldDefinition,
  ItemData,
  ItemDataIssue,
  RelationId,
} from './validateContentItemData'

import {
  findItemDataIssues,
  findReferenceTargets,
  findTenantLocales,
  idOf,
  isPresent,
  REFERENCE_TYPES,
  referenceIdsOf,
  referenceIssuesFor,
} from './validateContentItemData'

const BATCH_SIZE = 500
const MAX_EXAMPLES = 3

type StoredItem = Pick<ContentItem, 'data' | 'id' | 'slug'>

type FieldBreakage = { examples: string[]; itemIds: Set<string>; reason: string }

export type BrokenField = { count: number; examples: string[]; field: string; message: string }

/** The parts of a field definition an existing value can break on. */
const ruleOf = (field: FieldDefinition | undefined) =>
  field &&
  JSON.stringify({
    type: field.type,
    hasMany: Boolean(field.hasMany),
    localized: Boolean(field.localized),
    options: (field.options ?? []).map(({ value }) => value).sort(),
    relationTo: field.relationTo || null,
    required: Boolean(field.required),
    unique: Boolean(field.unique),
  })

const byKey = (fields: FieldDefinition[]) => new Map(fields.map((field) => [field.key, field]))

/** Keys whose rules changed; a new optional field cannot break an item, so it is left out. */
const changedKeysOf = (before: Map<string, FieldDefinition>, after: Map<string, FieldDefinition>) =>
  new Set(
    [...new Set([...after.keys(), ...before.keys()])].filter((key) => {
      const added = !before.has(key)
      return added
        ? Boolean(after.get(key)?.required)
        : ruleOf(before.get(key)) !== ruleOf(after.get(key))
    }),
  )

type BreakageTally = Map<string, FieldBreakage>

const addBreakage = (
  tally: BreakageTally,
  fieldKey: string,
  item: Pick<StoredItem, 'id' | 'slug'>,
  reason: string,
): void => {
  const breakage = tally.get(fieldKey) ?? { examples: [], itemIds: new Set<string>(), reason }
  const itemId = String(item.id)
  if (!breakage.itemIds.has(itemId)) {
    breakage.itemIds.add(itemId)
    if (breakage.examples.length < MAX_EXAMPLES) {
      breakage.examples.push(item.slug || `#${itemId}`)
    }
  }
  tally.set(fieldKey, breakage)
}

const toBrokenFields = (tally: BreakageTally): BrokenField[] =>
  [...tally].map(([field, { examples, itemIds, reason }]) => ({
    count: itemIds.size,
    examples,
    field,
    message: `${field}: ${itemIds.size} item(s) would break, e.g. ${examples.join(', ')}. ${reason}`,
  }))

const valuesOf = (item: StoredItem) => (item.data ?? {}) as ItemData

const topLevelKey = (issue: ItemDataIssue) => issue.field.split('.')[0]

type Scan = {
  after: Map<string, FieldDefinition>
  before: Map<string, FieldDefinition>
  changedKeys: Set<string>
  req: PayloadRequest
  tally: BreakageTally
  tenantId: RelationId
  tenantLocales: TenantLocales
}

const localizedToggleIssues = (scan: Scan, data: ItemData): ItemDataIssue[] =>
  [...scan.changedKeys]
    .filter((key) => {
      const [before, after] = [scan.before.get(key), scan.after.get(key)]
      return before && after && Boolean(before.localized) !== Boolean(after.localized)
    })
    .filter((key) => isPresent(data[key]))
    .map((key) => ({
      field: key,
      message: `${key} cannot switch localized while items hold values.`,
    }))

/** Issues the new definitions raise that the old ones did not, so an item already out of step is not blamed. */
const shapeIssues = (scan: Scan, data: unknown): ItemDataIssue[] => {
  const issuesAgainst = (fields: Map<string, FieldDefinition>) =>
    findItemDataIssues({ data, fields: [...fields.values()], tenantLocales: scan.tenantLocales })
  const knownPaths = new Set(issuesAgainst(scan.before).map(({ field }) => field))
  return issuesAgainst(scan.after).filter(({ field }) => !knownPaths.has(field))
}

/** Reference fields whose target changed, checked for a whole batch in one query per field. */
const referenceTargetIssues = async (scan: Scan, items: StoredItem[]) => {
  const retargeted = [...scan.changedKeys]
    .map((key) => [scan.before.get(key), scan.after.get(key)] as const)
    .filter(
      ([before, after]) =>
        before &&
        after &&
        REFERENCE_TYPES.has(after.type) &&
        (before.type !== after.type || before.relationTo !== after.relationTo),
    )
    .map(([, after]) => after as FieldDefinition)
  const lookups = retargeted.map(async (field) => {
    const idsPerItem = items.map((item) => referenceIdsOf(field, valuesOf(item)))
    const foundIds = await findReferenceTargets({
      field,
      ids: [...new Set(idsPerItem.flat())],
      req: scan.req,
      tenantId: scan.tenantId,
    })
    return idsPerItem.map((ids) => referenceIssuesFor(field, ids, foundIds))
  })
  const perField = await Promise.all(lookups)
  return items.map((_, index) => perField.flatMap((issuesPerItem) => issuesPerItem[index]))
}

const tallyBatch = async (scan: Scan, items: StoredItem[]) => {
  const referenceIssues = await referenceTargetIssues(scan, items)
  items.forEach((item, index) => {
    const data = valuesOf(item)
    const issues = [
      ...localizedToggleIssues(scan, data),
      ...shapeIssues(scan, data),
      ...referenceIssues[index],
    ]
    issues.forEach((issue) => addBreakage(scan.tally, topLevelKey(issue), item, issue.message))
  })
}

const fetchItemsAfter = async (
  scan: Scan,
  contentTypeId: RelationId,
  afterId: RelationId,
): Promise<StoredItem[]> => {
  const { docs } = await scan.req.payload.find({
    collection: 'content-items',
    depth: 0,
    limit: BATCH_SIZE,
    overrideAccess: true,
    pagination: false,
    req: scan.req,
    select: { slug: true, data: true },
    sort: 'id',
    where: {
      and: [
        { contentType: { equals: contentTypeId } },
        { tenant: { equals: scan.tenantId } },
        { id: { greater_than: afterId } },
      ],
    },
  })
  return docs as StoredItem[]
}

const scanItems = async (scan: Scan, contentTypeId: RelationId) => {
  let batch = await fetchItemsAfter(scan, contentTypeId, 0)
  await tallyBatch(scan, batch)
  while (batch.length === BATCH_SIZE) {
    batch = await fetchItemsAfter(scan, contentTypeId, batch[batch.length - 1].id)
    await tallyBatch(scan, batch)
  }
}

/** Items that share a value of a field newly made unique, found in one query per field. */
const tallyDuplicates = async (scan: Scan, contentTypeId: RelationId) => {
  const newlyUnique = [...scan.changedKeys].filter(
    (key) => scan.after.get(key)?.unique && !scan.before.get(key)?.unique,
  )
  for (const key of newlyUnique) {
    // Same scalar compare as the item-side unique check, as parameterised SQL.
    const { rows } = await scan.req.payload.db.pool.query<Pick<StoredItem, 'id' | 'slug'>>(
      `SELECT "id", "slug" FROM (
        SELECT "id", "slug", count(*) OVER (PARTITION BY "data" -> $2) AS "copies"
        FROM "content_items"
        WHERE "content_type_id" = $1 AND "tenant_id" = $3
          AND jsonb_typeof("data" -> $2) IN ('string', 'number', 'boolean')
          AND "data" ->> $2 <> ''
      ) AS "values" WHERE "copies" > 1 ORDER BY "id"`,
      [contentTypeId, key, scan.tenantId],
    )
    rows.forEach((item) =>
      addBreakage(scan.tally, key, item, `${key} must be unique: another item has the same value.`),
    )
  }
}

/**
 * Refuses a content-type update that existing items of the type would no longer pass, with how
 * many items break per field and a few of their slugs. Adding optional fields or loosening passes.
 */
export const refuseBreakingContentTypeChange: CollectionBeforeChangeHook<ContentType> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'update' || !originalDoc || data.fields === undefined) {
    return data
  }
  const before = byKey(originalDoc.fields ?? [])
  const after = byKey(data.fields ?? [])
  const changedKeys = changedKeysOf(before, after)
  const tenantId = idOf(originalDoc.tenant)
  if (changedKeys.size === 0 || tenantId === undefined) {
    return data
  }
  const scan: Scan = {
    after,
    before,
    changedKeys,
    req,
    tally: new Map(),
    tenantId,
    tenantLocales: await findTenantLocales(req, tenantId),
  }
  await scanItems(scan, originalDoc.id)
  await tallyDuplicates(scan, originalDoc.id)
  const brokenFields = toBrokenFields(scan.tally)
  if (brokenFields.length > 0) {
    throw new APIError(
      brokenFields.map(({ message }) => message).join(' '),
      422,
      { errors: brokenFields },
      true,
    )
  }
  return data
}
