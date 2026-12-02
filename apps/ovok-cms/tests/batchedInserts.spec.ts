import { describe, expect, it } from 'vitest'

import { MAX_BIND_PARAMETERS, withBatchedInserts } from '../src/db/batchedInserts'

/** A table of three columns, like a localized array's `_locales` table, and an insert that records each statement. */
function stubAdapter() {
  const statements: Array<Array<Record<string, unknown>>> = []
  const instance = {
    insert: ({ values }: { values: Array<Record<string, unknown>> }) => {
      statements.push(values)
      return Promise.resolve(values)
    },
    tables: { strings_locales: { _locale: {}, _parent_id: {}, value: {} } },
  }
  const adapter = withBatchedInserts({ adapter: { name: 'stub', init: () => instance } as never })
  return { insert: (adapter.init({} as never) as never as typeof instance).insert, statements }
}

const rows = Array.from({ length: 30_000 }, (_, index) => ({
  _locale: 'zh',
  _parent_id: `row-${index}`,
  value: `${index}`,
}))

describe('withBatchedInserts', () => {
  it('should keep every statement within the Postgres parameter limit', async () => {
    const { insert, statements } = stubAdapter()

    await insert({ db: {}, tableName: 'strings_locales', values: rows } as never)

    expect(Math.max(...statements.map((values) => values.length * 3))).toBeLessThanOrEqual(
      MAX_BIND_PARAMETERS,
    )
  })

  it('should return every inserted row in order', async () => {
    const { insert } = stubAdapter()

    const inserted = await insert({ db: {}, tableName: 'strings_locales', values: rows } as never)

    expect(inserted).toEqual(rows)
  })

  it('should send a small insert as one statement', async () => {
    const { insert, statements } = stubAdapter()

    await insert({ db: {}, tableName: 'strings_locales', values: rows.slice(0, 10) } as never)

    expect(statements).toHaveLength(1)
  })
})
