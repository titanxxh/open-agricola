import { afterEach, beforeEach, expect, it } from 'vitest'
import type { PostgresDatabase } from '../database/postgres'
import { createTestDatabase } from './_helpers/postgres'

let db: PostgresDatabase
beforeEach(async () => { db = await createTestDatabase() })
afterEach(async () => { await db.close() })

it('drops the retired public card registry', async () => {
  expect(await db.prepare("SELECT to_regclass('workshop_public_versions') AS name").get()).toEqual({ name: null })
  expect(await db.prepare("SELECT count(*)::integer AS count FROM pg_proc WHERE pronamespace = current_schema()::regnamespace AND proname IN ('record_workshop_public_version','record_inserted_workshop_public_version')").get())
    .toEqual({ count: 0 })
})
