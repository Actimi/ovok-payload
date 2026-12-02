import type { PostgresAdapter } from '@payloadcms/db-postgres'
import type { DatabaseAdapterObj } from 'payload'

/** Postgres refuses a statement with more bind parameters than this. */
export const MAX_BIND_PARAMETERS = 65_535

type InsertArgs = Parameters<PostgresAdapter['insert']>[0]
type InsertedRow = Record<string, unknown>

/** How many rows of `tableName` one statement can hold: each row takes at most one parameter per column. */
const rowsPerStatement = ({
  adapter,
  tableName,
}: {
  adapter: PostgresAdapter
  tableName: string
}) =>
  Math.max(
    1,
    Math.floor(
      MAX_BIND_PARAMETERS / Math.max(1, Object.keys(adapter.tables[tableName] ?? {}).length),
    ),
  )

/**
 * Payload writes every row of an array, and each of its locales, in one INSERT. A translations group of 3,000+
 * strings in seven languages needs more parameters than Postgres takes, so the save fails. Larger inserts go in
 * batches instead, in the same transaction and order.
 */
export function withBatchedInserts({
  adapter,
}: {
  adapter: DatabaseAdapterObj<PostgresAdapter>
}): DatabaseAdapterObj<PostgresAdapter> {
  return {
    ...adapter,
    init: (args) => {
      const instance = adapter.init(args)
      const insertAll = instance.insert
      instance.insert = async (insertArgs: InsertArgs): Promise<InsertedRow[]> => {
        const rows = Array.isArray(insertArgs.values) ? insertArgs.values : [insertArgs.values]
        const batchSize = rowsPerStatement({ adapter: instance, tableName: insertArgs.tableName })
        if (rows.length <= batchSize) {
          return insertAll.call(instance, insertArgs)
        }

        const inserted: InsertedRow[] = []
        for (let start = 0; start < rows.length; start += batchSize) {
          const values = rows.slice(start, start + batchSize)
          inserted.push(...(await insertAll.call(instance, { ...insertArgs, values })))
        }
        return inserted
      }
      return instance
    },
  }
}
