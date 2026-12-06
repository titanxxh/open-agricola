import { test as base } from '@playwright/test'
import { getDb } from '../server/db'

export const test = base.extend<object, { databaseLifetime: void }>({
  databaseLifetime: [async ({ playwright: _playwright }, runTests) => {
    try { await runTests() } finally { await getDb().close() }
  }, { scope: 'worker', auto: true }],
})
