import { describe, expect, it, vi } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { withPinnedFghPool } from './_helpers/fgh-pool'

vi.resetModules()
vi.doMock('../../shared/contract/fgh-decks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../shared/contract/fgh-decks')>()
  return { ...actual, FGH_DECKS_ENABLED: true, exposedRevisedDeckIds: () => [...actual.baseRevisedDeckIds, ...actual.fghDeckIds] }
})
vi.doMock('../../shared/cards/catalog', async importOriginal =>
  withPinnedFghPool(await importOriginal<typeof import('../../shared/cards/catalog')>()))
const { handleGameRoute, setSession } = await import('../game-router.ts')
const { GameSession } = await import('../game/authoritative-session.ts')

type MockRes = ServerResponse & { statusCode: number; body: string }

const mockReq = (method: string, url: string, body: unknown = null): IncomingMessage => {
  const bodyStr = body ? JSON.stringify(body) : ''
  let dataEmitted = false
  const req = {
    method,
    url,
    headers: {},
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

const mockRes = (): MockRes => {
  let statusCode = 200
  let body = ''
  return {
    get statusCode() { return statusCode },
    set statusCode(v) { statusCode = v },
    get body() { return body },
    writeHead(code: number) { statusCode = code },
    end(data?: string) { body = data ?? '' },
  } as unknown as MockRes
}

const post = async (url: string, body: object) => {
  const res = mockRes()
  await handleGameRoute(mockReq('POST', url, body), res)
  return res
}

describe.each(['/api/game/new', '/api/game/new-sandbox'])('revised decks through %s', (url) => {
  it('rejects decks that cannot fill every hand without replacing the game', async () => {
    setSession(new GameSession(12345))
    const previous = mockRes()
    await handleGameRoute(mockReq('GET', '/api/game/state'), previous)

    const res = await post(url, { playerCount: 2, deckIds: ['f'] })
    expect(res.statusCode).toBe(400)
    expect(JSON.parse(res.body)).toMatchObject({
      ok: false, code: 'revised_pool_insufficient',
      shortfall: { code: 'revised_pool_insufficient', playerCount: 2, deckIds: ['F'], needed: { occupation: 14, minor: 14 } },
    })
    const current = mockRes()
    await handleGameRoute(mockReq('GET', '/api/game/state'), current)
    expect(JSON.parse(current.body).state).toEqual(JSON.parse(previous.body).state)
  })

  it('starts a game dealt from decks that can fill every hand', async () => {
    const res = await post(url, { playerCount: 2, deckIds: ['G', 'F'] })
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body).state.deckIds).toEqual(['F', 'G'])
  })
})
