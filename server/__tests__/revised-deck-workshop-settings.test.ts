import { afterAll, describe, expect, it, vi } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createTestDatabase } from './_helpers/postgres'
import { withPinnedFghPool } from './_helpers/fgh-pool'

const db = await createTestDatabase()
afterAll(async () => { await db.close() })
const NOW = Date.now()
await db.prepare('INSERT INTO users (id, username, display_name, password_hash, created_at, last_login_at) VALUES (?,?,?,?,?,?)')
  .run('u1', 'alice', 'Alice', 'hash', NOW, null)

vi.resetModules()
vi.doMock('../../shared/contract/fgh-decks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../shared/contract/fgh-decks')>()
  return { ...actual, FGH_DECKS_ENABLED: true, exposedRevisedDeckIds: () => [...actual.baseRevisedDeckIds, ...actual.fghDeckIds] }
})
vi.doMock('../../shared/cards/catalog', async importOriginal =>
  withPinnedFghPool(await importOriginal<typeof import('../../shared/cards/catalog')>()))
vi.doMock('../db.ts', () => ({ getDb: () => db, cleanExpiredSessions: () => {} }))
vi.doMock('../auth.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../auth.ts')>(),
  validateSession: async (token: string) => token === 'tok-alice' ? { id: 'u1', username: 'alice', displayName: 'Alice' } : null,
  extractToken: (header: string | undefined) => /^Bearer\s+(.+)$/i.exec(header ?? '')?.[1] ?? '',
}))
const { handleWorkshopRoute } = await import('../workshop.ts')

const mockReq = (method: string, url: string, body: unknown = null): IncomingMessage => {
  const bodyStr = body ? JSON.stringify(body) : ''
  let dataEmitted = false
  const req = {
    method,
    url,
    headers: { authorization: 'Bearer tok-alice' },
    on(event: string, cb: (chunk?: Buffer) => void) {
      if (event === 'data' && bodyStr && !dataEmitted) {
        dataEmitted = true
        cb(Buffer.from(bodyStr))
      }
      if (event === 'end') cb()
      return req
    },
  } as unknown as IncomingMessage
  return req
}

const mockRes = () => {
  let statusCode = 200
  let body = ''
  return {
    get statusCode() { return statusCode },
    get body() { return body },
    writeHead(code: number) { statusCode = code },
    end(data?: string) { body = data ?? '' },
    getHeader: () => undefined,
    setHeader: () => undefined,
  } as unknown as ServerResponse & { statusCode: number; body: string }
}

const route = async (method: string, body: unknown = null) => {
  const res = mockRes()
  await handleWorkshopRoute(mockReq(method, '/api/workshop/sandbox', body), res)
  return res
}

describe('Workshop sandbox settings with revised decks', () => {
  it('rejects decks that cannot fill every hand and keeps the saved settings', async () => {
    const saved = await route('POST', { workshop_card_ids: [], settings: { player_count: 2, deck_ids: ['F', 'G'] } })
    expect(saved.statusCode).toBe(200)
    expect(JSON.parse(saved.body).settings.deck_ids).toEqual(['F', 'G'])

    const short = await route('POST', { workshop_card_ids: [], settings: { player_count: 3, deck_ids: ['F'] } })
    expect(short.statusCode).toBe(400)
    expect(JSON.parse(short.body)).toMatchObject({
      ok: false, code: 'revised_pool_insufficient',
      error: expect.stringMatching(/^Decks F cannot fill 3 hands/),
      shortfall: { playerCount: 3, deckIds: ['F'], needed: { occupation: 21, minor: 21 } },
    })

    const current = await route('GET')
    expect(JSON.parse(current.body).settings).toMatchObject({ player_count: 2, deck_ids: ['F', 'G'] })
  })

  it('counts the chosen Workshop cards toward the pool', async () => {
    await db.prepare(`INSERT INTO workshop_cards (id, author_id, card_id, card_type, name, card_json, created_at, updated_at)
      VALUES ('w-occ', 'u1', 'CUSTOM_PoolFiller', 'occupation', 'Pool Filler', '{}', ?, ?)`).run(NOW, NOW)
    const settings = { player_count: 2, deck_ids: ['G'] }
    const short = await route('POST', { workshop_card_ids: [], settings })
    expect(short.statusCode).toBe(400)
    expect(JSON.parse(short.body)).toMatchObject({ shortfall: { needed: { occupation: 14 }, eligible: { occupation: 13 } } })

    await db.prepare(`INSERT INTO workshop_cards (id, author_id, card_id, card_type, name, card_json, created_at, updated_at)
      VALUES ('w-large', 'u1', 'CUSTOM_LargeTable', 'occupation', 'Large Table', '{"players":"3+"}', ?, ?)`).run(NOW, NOW)
    const restricted = await route('POST', { workshop_card_ids: ['w-large'], settings })
    expect(restricted.statusCode).toBe(400)
    expect(JSON.parse(restricted.body)).toMatchObject({ shortfall: { eligible: { occupation: 13 } } })

    const filled = await route('POST', { workshop_card_ids: ['w-occ'], settings })
    expect(filled.statusCode).toBe(200)
    expect(JSON.parse(filled.body).settings.deck_ids).toEqual(['G'])
  })
})

