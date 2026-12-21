export const TEST_SCHEMA_MAX_AGE_MS = 12 * 60 * 60 * 1000

const TIMESTAMPED_TEST_SCHEMA = /^test_([0-9a-f]{12})7[0-9a-f]{3}[89ab][0-9a-f]{15}$/

export function testSchemaCreatedAt(schema) {
  const match = TIMESTAMPED_TEST_SCHEMA.exec(schema)
  return match ? Number.parseInt(match[1], 16) : undefined
}

export async function dropStaleTestSchemas(client, { now = Date.now(), log = console.warn } = {}) {
  await client.query('SET statement_timeout = 0')
  const { rows } = await client.query("SELECT nspname FROM pg_namespace WHERE nspname LIKE 'test\\_%' ORDER BY nspname")
  const stale = rows.map(row => row.nspname).filter(name => {
    const createdAt = testSchemaCreatedAt(name)
    return createdAt !== undefined && now - createdAt > TEST_SCHEMA_MAX_AGE_MS
  })
  for (const name of stale) {
    log(`[services] dropping test schema "${name}" left by an interrupted test run`)
    await client.query(`DROP SCHEMA IF EXISTS "${name}" CASCADE`)
  }
  return stale
}
