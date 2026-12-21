// @covers scripts/test-schemas.mjs
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { expect, it } from 'vitest'
import { getTestDatabaseUrl, testSchemaName } from '../../server/__tests__/_helpers/postgres'
import { dropStaleTestSchemas, TEST_SCHEMA_MAX_AGE_MS, testSchemaCreatedAt } from '../test-schemas.mjs'

it('reads the creation time back from every generated test schema name', () => {
  const now = Date.UTC(2026, 11, 21, 10, 0, 0, 123)
  for (let i = 0; i < 100; i++) {
    const name = testSchemaName(now)
    expect(name).toMatch(/^test_[a-f0-9]{32}$/)
    expect(testSchemaCreatedAt(name)).toBe(now)
  }
  expect(testSchemaCreatedAt(`test_${randomUUID().replaceAll('-', '')}`)).toBeUndefined()
})

it('drops only timestamped test schemas older than the age limit', async () => {
  const now = Date.now()
  const stale = testSchemaName(now - TEST_SCHEMA_MAX_AGE_MS - 60_000)
  const fresh = testSchemaName(now - TEST_SCHEMA_MAX_AGE_MS + 60_000)
  const legacy = `test_${randomUUID().replaceAll('-', '')}`
  const client = new Client({ connectionString: getTestDatabaseUrl() })
  await client.connect()
  try {
    for (const name of [stale, fresh, legacy]) await client.query(`CREATE SCHEMA "${name}"; CREATE TABLE "${name}".t(id int)`)
    const logged: string[] = []

    const dropped = await dropStaleTestSchemas(client, { now, log: (message: string) => logged.push(message) })

    expect(dropped).toContain(stale)
    expect(dropped).not.toContain(fresh)
    expect(dropped).not.toContain(legacy)
    expect(logged).toContainEqual(expect.stringContaining(`"${stale}"`))
    const left = (await client.query('SELECT nspname FROM pg_namespace WHERE nspname = ANY($1)', [[stale, fresh, legacy]])).rows.map(row => row.nspname)
    expect(left.sort()).toEqual([fresh, legacy].sort())
  } finally {
    try { for (const name of [stale, fresh, legacy]) await client.query(`DROP SCHEMA IF EXISTS "${name}" CASCADE`) } finally { await client.end() }
  }
}, 60_000)
