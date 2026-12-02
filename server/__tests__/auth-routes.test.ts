import { Readable } from 'node:stream'
import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let routeHandler: ((req: IncomingMessage, res: ServerResponse) => void | Promise<void>) | null = null
const originalNodeEnv = process.env.NODE_ENV
const wsServerMocks = vi.hoisted(() => ({
  endRoomsForUser: vi.fn(() => ({ endedRoomIds: [] })),
  closeUserConnections: vi.fn(),
}))

vi.mock('node:http', async () => {
  const actual = await vi.importActual<typeof import('node:http')>('node:http')
  return {
    ...actual,
    createServer: (handler: typeof routeHandler) => {
      routeHandler = handler
      return { listen: vi.fn(), on: vi.fn(), close: vi.fn() }
    },
  }
})

vi.mock('../connection/ws-server.ts', () => ({
  createWsServer: () => ({
    authority: { instanceId: 'auth-routes-test' },
    applyInvalidation: async (operation: { kind: string; subjectId: string; roomIds: string[] }) => {
      if (operation.kind === 'user') {
        wsServerMocks.endRoomsForUser(operation.subjectId, operation.roomIds)
        wsServerMocks.closeUserConnections(operation.subjectId)
      }
    },
    lobby: {
      getRooms: () => [],
      dissolveRoomById: () => ({ ok: true }),
      endRoomsForUser: wsServerMocks.endRoomsForUser,
    },
    closeUserConnections: wsServerMocks.closeUserConnections,
    shutdown: vi.fn(),
  }),
}))

vi.mock('../shutdown', async importOriginal => ({
  ...await importOriginal<typeof import('../shutdown')>(),
  installShutdownHandlers: () => ({ start: vi.fn(), started: false }),
}))

vi.mock('../oauth/providers.ts', () => ({
  assertOAuthProvider: (provider: string) => {
    if (provider !== 'github' && provider !== 'google') throw new Error('unsupported oauth provider')
  },
  buildOAuthAuthorizationUrl: (_provider: string, state: string) => `https://oauth.example/authorize?state=${state}`,
  exchangeOAuthCode: vi.fn(),
}))

vi.mock('../db.ts', async () => {
  const { createTestDatabase } = await import('./_helpers/postgres')
  const db = await createTestDatabase()
  return { getDb: () => db, initializeDatabase: async () => {}, cleanExpiredSessions: async () => {} }
})
afterAll(async () => {
  vi.clearAllTimers()
  vi.useRealTimers()
  await (await import('../db.ts')).getDb().close()
})


const {
  changePassword,
  claimPendingAccountDeletion,
  finishAccountDeletion,
  createEmailVerificationToken,
  createLocalUserForTests,
  createSession,
  deleteAccount,
  login,
  registerPasswordUser,
  requestAccountDeletion,
  validateSession,
} = await import('../auth.ts')
const { createOAuthState, createOnboardingTicket, findIdentity, getOnboardingTicket, linkIdentity } = await import('../oauth/store.ts')
const { exchangeOAuthCode } = await import('../oauth/providers.ts')
const { createInvite, hashInviteCode } = await import('../invites.ts')
const { getDb } = await import('../db.ts')
const { authCookieNames } = await import('../auth-cookies.ts')
const emailModule = await import('../email.ts')

// Keep background workers idle unless a test explicitly schedules a competing drain.
// Database time, request I/O and retry deadlines still use the real clock.
vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
await import('../index.ts')

type JsonResponse = {
  status: number
  headers: Record<string, string | string[]>
  json: Record<string, unknown>
}

class MockReq extends Readable {
  override _read(): void {}
  method: string
  url: string
  headers: Record<string, string | undefined>
  socket = { remoteAddress: '127.0.0.1' }

  constructor(method: string, url: string, body: unknown, headers: Record<string, string>) {
    super()
    this.method = method
    this.url = url
    this.headers = { host: 'localhost' }
    for (const [key, value] of Object.entries(headers)) this.headers[key.toLowerCase()] = value
    if (body !== undefined) this.push(Buffer.from(body instanceof URLSearchParams ? body.toString() : JSON.stringify(body)))
    this.push(null)
  }
}

class MockRes {
  statusCode = 200
  headers: Record<string, string | string[]> = {}
  body = ''
  done: Promise<void>
  private finish!: () => void

  constructor() {
    this.done = new Promise(resolve => { this.finish = resolve })
  }

  writeHead(status: number, headers?: Record<string, string | string[]>): void {
    this.statusCode = status
    if (headers) Object.assign(this.headers, headers)
  }

  setHeader(name: string, value: string | string[]): void {
    this.headers[name] = value
  }

  end(chunk?: string | Buffer): void {
    if (chunk) this.body += chunk.toString()
    this.finish()
  }
}

async function requestJson(
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<JsonResponse> {
  if (!routeHandler) throw new Error('route handler was not captured')
  const navigation = method === 'GET' && (url.includes('/callback') || url.startsWith('/api/auth/verify-email'))
  const native = Object.keys(headers).some(key => key.toLowerCase() === 'authorization')
  const browserHeaders = navigation || native || body instanceof URLSearchParams ? {} : { Origin: new URL(process.env.PUBLIC_APP_ORIGIN ?? 'http://localhost').origin, 'X-OA-Browser-Protocol': '2' }
  const host = process.env.PUBLIC_API_BASE ? new URL(process.env.PUBLIC_API_BASE).host : 'localhost'
  const req = new MockReq(method, url, body, { Host: host, ...browserHeaders, ...headers }) as unknown as IncomingMessage
  const res = new MockRes()
  await routeHandler(req, res as unknown as ServerResponse)
  await res.done
  return {
    status: res.statusCode,
    headers: Object.fromEntries(
      Object.entries(res.headers).map(([key, value]) => [key, Array.isArray(value) ? value.join(', ') : value]),
    ),
    json: res.body ? JSON.parse(res.body) as Record<string, unknown> : {},
  }
}

function cookiePairFromSetCookie(header: string | string[] | undefined, name: string): string {
  const raw = Array.isArray(header) ? header.find(value => value.includes(`${name}=`)) : String(header ?? '')
  const part = raw.split(', ').find(value => value.includes(`${name}=`)) ?? raw
  const match = part.match(new RegExp(`${name}=[^;]*`))
  if (!match) throw new Error(`missing ${name} cookie`)
  return match[0]
}

function oauthCookieForState(state: string): string {
  return `${authCookieNames().oauthState}=${encodeURIComponent(state)}`
}

function startOAuthCookie(res: JsonResponse): string {
  return cookiePairFromSetCookie(res.headers['Set-Cookie'], authCookieNames().oauthState)
}

function prereleaseAuthorityRequests({ seedGeneration = true } = {}) {
  vi.stubEnv('PUBLIC_APP_ORIGIN', 'https://formal.example.test')
  vi.stubEnv('PUBLIC_API_BASE', 'https://api.example.test')
  vi.stubEnv('PRERELEASE_ENTRY_ENABLED', 'true')
  vi.stubEnv('PRERELEASE_APP_ORIGIN', 'https://pre.beta.test')
  vi.stubEnv('PRERELEASE_IDENTITY_SERVICE_KEY', 'service-key-with-at-least-32-bytes')
  const binding = { protocolVersion: 1, channel: 'prerelease', targetOrigin: 'https://pre.beta.test' }
  const targetHeaders = { Authorization: 'Bearer service-key-with-at-least-32-bytes' }
  const fixtureGeneration = '00000000-0000-4000-8000-000000000001'
  const target = (path: string, input = {}) => requestJson('POST', `/api/prerelease/${path}`, { ...binding, generationId: fixtureGeneration, ...input }, targetHeaders)
  const enter = async (token: string | null, generationId = fixtureGeneration) => {
    if (seedGeneration) {
      const inserted = await getDb().prepare(`INSERT INTO prerelease_identity_generations(id,target_origin,target_id,prepared_at)
        VALUES(?,?,'fixture-pre',1) ON CONFLICT(id) DO NOTHING`).run(fixtureGeneration, binding.targetOrigin)
      if (inserted.changes) {
        const auditOperationId = '90000000-0000-4000-8000-000000000001'
        await getDb().prepare(`INSERT INTO prerelease_identity_owner_operations(operation_id,generation_id,action,request_hash,completed_at,identity_manifest_sha256,identity_count,verification_receipt_sha256)
          VALUES(?,?,'audit-complete','fixture',1,?,0,?)`).run(auditOperationId, fixtureGeneration, 'a'.repeat(64), 'b'.repeat(64))
        await getDb().prepare('UPDATE prerelease_identity_generations SET admission_open=true,audit_operation_id=? WHERE id=?').run(auditOperationId, fixtureGeneration)
      }
    }
    const verifier = 'v'.repeat(43)
    const issued = await requestJson('POST', '/api/prerelease/handoffs', {
      ...binding, browserChallenge: createHash('sha256').update(verifier).digest('base64url'), returnTo: 'https://formal.example.test/',
    }, { Cookie: `${authCookieNames().session}=${token}`, Origin: 'https://formal.example.test' })
    expect(issued.status).toBe(200)
    const exchanged = await target('exchange', { generationId, code: issued.json.code, browserVerifier: verifier, returnTo: 'https://formal.example.test/' })
    expect(exchanged.status).toBe(200)
    const state = exchanged.json.state
    if (!state || typeof state !== 'object' || !('grantId' in state) || typeof state.grantId !== 'string') throw new Error('Expected grant ID')
    return state.grantId
  }
  return { enter, target, targetHeaders, status: (grantId: string, generationId = fixtureGeneration) => target('status', { grantId, generationId }) }
}

describe('auth routes', () => {
  beforeEach(async () => {
    wsServerMocks.endRoomsForUser.mockClear()
    wsServerMocks.closeUserConnections.mockClear()
    vi.mocked(exchangeOAuthCode).mockReset()
    vi.stubEnv('REPLAY_TRUST_PROXY', 'true')
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'http://localhost')
    process.env.DISABLE_RATE_LIMIT = '1'
    process.env.ACCOUNT_REGISTRATION_POLICY = 'open'
    const { RoomDirectory } = await import('../game/room-directory')
    const directory = new RoomDirectory(getDb())
    const instance = await getDb().prepare('SELECT lease_until FROM app_instances WHERE instance_id=?')
      .get<{ lease_until: number }>('auth-routes-test')
    if (!instance) {
      await directory.register('auth-routes-test', 'http://test', 'test')
      await directory.activate('auth-routes-test')
    } else await directory.heartbeat('auth-routes-test', instance.lease_until)
    ;(await getDb().exec(`
      DELETE FROM prerelease_identity_handoffs;
      DELETE FROM prerelease_identity_grants;
      DELETE FROM prerelease_identity_events;
      DELETE FROM prerelease_identity_owner_operations;
      DELETE FROM prerelease_identity_generations;
      DELETE FROM github_propose_audit;
      DELETE FROM github_propose_rate_limit;
      DELETE FROM workshop_card_versions;
      DELETE FROM sandbox_cards;
      DELETE FROM sandbox_settings;
      DELETE FROM card_comments;
      DELETE FROM card_likes;
      DELETE FROM workshop_cards;
      DELETE FROM bug_reports;
      DELETE FROM game_replay_steps;
      DELETE FROM game_replays;
      DELETE FROM game_result_players;
      DELETE FROM game_results;
      DELETE FROM game_contexts;
      DELETE FROM room_players;
      DELETE FROM rooms;
      DELETE FROM account_invites;
      DELETE FROM reserved_usernames;
      DELETE FROM oauth_onboarding_tickets;
      DELETE FROM oauth_states;
      DELETE FROM auth_identities;
      DELETE FROM email_verification_tokens;
      DELETE FROM sessions;
      DELETE FROM users;
    `))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalNodeEnv
    delete process.env.ENABLE_AUTH_TEST_HELPERS
    delete process.env.PUBLIC_APP_ORIGIN
    delete process.env.PUBLIC_API_BASE
    delete process.env.CORS_ORIGIN
    delete process.env.ACCOUNT_REGISTRATION_POLICY
    delete process.env.ADMIN_USERS
    delete process.env.EMAIL_DELIVERY
    delete process.env.DISABLE_RATE_LIMIT
  })

  it('marks delegated private Workshop drafts and game state as no-store', async () => {
    const alice = await createLocalUserForTests('cache_alice', 'password123')
    const bob = await createLocalUserForTests('cache_bob', 'password123')
    const aliceHeaders = { Cookie: `${authCookieNames().session}=${await createSession(alice.id)}` }
    const bobHeaders = { Cookie: `${authCookieNames().session}=${await createSession(bob.id)}` }
    for (const [name, headers] of [['Alice draft', aliceHeaders], ['Bob draft', bobHeaders]] satisfies Array<[string, Record<string, string>]>) {
      const cardId = name === 'Alice draft' ? 'CUSTOM_CacheAlice' : 'CUSTOM_CacheBob'
      const created = await requestJson('POST', '/api/workshop/cards', {
        card_id: cardId, card_type: 'minor', name,
        card_json: { id: cardId, name, deck: 'CUSTOM', number: 0, desc: [] },
      }, headers)
      expect(created.status).toBe(200)
    }
    const mine = await requestJson('GET', '/api/workshop/cards?scope=mine', undefined, aliceHeaders)
    expect(mine.status).toBe(200)
    expect(mine.json).toMatchObject({ ok: true, cards: [expect.objectContaining({ name: 'Alice draft', author_id: alice.id })] })
    expect(JSON.stringify(mine.json)).not.toContain('Bob draft')
    expect(mine.headers['Cache-Control']).toBe('no-store')
    const created = await requestJson('POST', '/api/game/new', { seed: 42, playerCount: 2 }, aliceHeaders)
    expect(created.status).toBe(200)
    const current = await requestJson('GET', '/api/game/state', undefined, aliceHeaders)
    expect(current.status).toBe(200)
    expect(current.json.state).toEqual(created.json.state)
    expect(current.json.state).toMatchObject({ players: [expect.any(Object), expect.any(Object)] })
    expect(current.headers['Cache-Control']).toBe('no-store')
    const { disposeSandboxSessionsForUser } = await import('../game-router')
    disposeSandboxSessionsForUser(alice.id)
  })

  it('retains explicit public immutable caching through the dispatcher', async () => {
    const { recordingResources } = await import('./_helpers/recording')
    const runtime = await import('../storage/runtime')
    const recording = await recordingResources(getDb())
    vi.spyOn(runtime, 'getResources').mockReturnValue(recording.resources.storage)
    try {
      const response = await requestJson('GET', `/replay-viewers/${recording.replay.viewerBuildId}/manifest.json`)
      expect(response.status).toBe(200)
      expect(response.json).toMatchObject({ entrypoint: 'index.html', files: { 'index.html': expect.any(String) } })
      expect(response.headers['Cache-Control']).toBe('public, max-age=31536000, immutable')
    } finally { await recording.close() }
  })

  it('login sets an HttpOnly session cookie and does not return token', async () => {
    await createLocalUserForTests('cookieuser', 'password123', 'Cookie User')
    const res = await requestJson('POST', '/api/auth/login', { username: 'cookieuser', password: 'password123' })
    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ ok: true, user: { username: 'cookieuser' } })
    expect(res.json.token).toBeUndefined()
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=`)
    expect(res.headers['Set-Cookie']).toContain('HttpOnly')
    expect(res.headers['Set-Cookie']).toContain('SameSite=Lax')
  })

  it('advertises the deployed browser boundary only with complete production identity', async () => {
    expect((await requestJson('GET', '/api/auth/browser-policy')).status).toBe(503)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'https://open-agricola.titanxxh.com/')
    vi.stubEnv('PUBLIC_API_BASE', 'https://openagapi.titanxxh.com')
    vi.stubEnv('GAME_BUILD_ID', 'a'.repeat(40))
    const policy = await requestJson('GET', '/api/auth/browser-policy')
    expect(policy.status).toBe(200)
    expect(policy.json).toEqual({ version: 2, buildId: 'a'.repeat(40), appOrigin: 'https://open-agricola.titanxxh.com', apiOrigin: 'https://openagapi.titanxxh.com' })
    expect(policy.headers['Cache-Control']).toBe('no-store')
    vi.stubEnv('GAME_BUILD_ID', '')
    expect((await requestJson('GET', '/api/auth/browser-policy')).status).toBe(503)
  })

  it('rejects cached and sibling clients before login or private reads', async () => {
    const user = await createLocalUserForTests('boundary_user', 'password123', 'Boundary')
    const token = await createSession(user.id)
    const cookie = `${authCookieNames().session}=${token}`
    expect((await requestJson('GET', '/api/auth/me', undefined, { Cookie: cookie, 'X-OA-Browser-Protocol': '' })).status).toBe(426)
    expect((await requestJson('GET', '/api/auth/me', undefined, { Cookie: cookie, Origin: 'https://pre.titanxxh.com' })).status).toBe(403)
    const login = await requestJson('POST', '/api/auth/login', { username: user.username, password: 'password123' }, { 'X-OA-Browser-Protocol': '' })
    expect(login.status).toBe(426)
    expect(login.headers['Set-Cookie']).toBeUndefined()
  })

  it('rejects ambiguous session cookies even when one value is valid', async () => {
    const user = await createLocalUserForTests('duplicatecookie', 'password123', 'Duplicate Cookie')
    const validToken = (await createSession(user.id))

    for (const cookie of [
      `${authCookieNames().session}=stale; ${authCookieNames().session}=${validToken}`,
      `${authCookieNames().session}=${validToken}; ${authCookieNames().session}=stale`,
    ]) {
      const res = await requestJson('GET', '/api/auth/me', undefined, { Cookie: cookie })

      expect(res.status).toBe(401)
      expect(res.json).toMatchObject({ ok: false, code: 'not_authenticated' })
    }
  })

  it('delete account requires authentication', async () => {
    const res = await requestJson('DELETE', '/api/auth/account')

    expect(res.status).toBe(401)
    expect(res.json).toMatchObject({ ok: false, code: 'not_authenticated' })
    expect(wsServerMocks.endRoomsForUser).not.toHaveBeenCalled()
  })

  it('delete account removes the current user and clears the session cookie', async () => {
    const user = await createLocalUserForTests('delete_route', 'password123', 'Delete Route')
    const token = (await createSession(user.id))
    const now = Date.now()
    ;(await getDb().prepare(`
      INSERT INTO rooms (id, created_by, state_json, max_players, status, version, custom_card_ids, created_at, updated_at)
      VALUES (?, ?, ?, 2, 'playing', 1, '[]', ?, ?)
    `).run('route-room', user.id, '{"private":"name"}', now, now))
    ;(await getDb().prepare('INSERT INTO room_players (room_id, user_id, player_index, joined_at) VALUES (?, ?, ?, ?)')
      .run('route-room', user.id, 0, now))

    const res = await requestJson('DELETE', '/api/auth/account', undefined, {
      Cookie: `${authCookieNames().session}=${token}`,
    })

    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ ok: true, pending: false, operationId: expect.any(String) })
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=;`)
    expect((await validateSession(token))).toBeNull()
    expect(((await getDb().prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').get(user.id)) as { n: number }).n).toBe(0)
    expect(((await getDb().prepare('SELECT COUNT(*) AS n FROM rooms WHERE id = ?').get('route-room')) as { n: number }).n).toBe(0)
    expect(wsServerMocks.endRoomsForUser).toHaveBeenCalledWith(user.id, ['route-room'])
    expect(wsServerMocks.closeUserConnections).toHaveBeenCalledWith(user.id)
  })

  it('defers account deletion while the background invalidation drain is running', async () => {
    const { InvalidationStore } = await import('../invalidation')
    const auth = await import('../auth')
    const user = await createLocalUserForTests('delete_drain', 'password123')
    const token = await createSession(user.id)
    if (!token) throw new Error('Expected a session token')
    const started = Promise.withResolvers<void>(), release = Promise.withResolvers<void>(), drained = Promise.withResolvers<void>()
    const originalDrain = InvalidationStore.prototype.drain
    vi.spyOn(InvalidationStore.prototype, 'drain').mockImplementationOnce(async function (this: InstanceType<typeof InvalidationStore>, ...args) {
      started.resolve()
      await release.promise
      try { await originalDrain.apply(this, args) } finally { drained.resolve() }
    })
    vi.advanceTimersByTime(1000)
    await started.promise
    try {
      const requestedAt = Date.now()
      const res = await requestJson('DELETE', '/api/auth/account', undefined, { Cookie: `${authCookieNames().session}=${token}` })
      expect(res.status).toBe(202)
      expect(res.json).toMatchObject({ ok: true, pending: true, operationId: expect.any(String) })
      expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=;`)
      expect(await validateSession(token)).toBeNull()
      expect((await requestJson('GET', '/api/auth/me', undefined, { Cookie: `${authCookieNames().session}=${token}` })).status).toBe(401)
      const operation = await new InvalidationStore(getDb()).latest('user', user.id)
      expect(operation).toMatchObject({ id: res.json.operationId, pending: true })
      const deferred = await getDb().prepare('SELECT last_error_code, next_attempt_at, claim_token FROM account_deletion_requests WHERE user_id=?')
        .get<{ last_error_code: string; next_attempt_at: number; claim_token: string | null }>(user.id)
      expect(deferred).toMatchObject({ last_error_code: 'instances_retiring', claim_token: null })
      if (!deferred) throw new Error('Expected a durable deletion retry')
      expect(deferred.next_attempt_at).toBeGreaterThanOrEqual(requestedAt + 1000)
      release.resolve()
      await drained.promise
      expect(await new InvalidationStore(getDb()).latest('user', user.id)).toMatchObject({ pending: false })
      // Wait for the real persisted backoff; advancing only interval scheduling cannot bypass it.
      await new Promise(done => setTimeout(done, Math.max(0, deferred.next_attempt_at - Date.now() + 10)))
      const deleted = Promise.withResolvers<boolean>()
      vi.spyOn(auth, 'finishAccountDeletion').mockImplementationOnce(async claim => {
        const result = await finishAccountDeletion(claim)
        deleted.resolve(result)
        return result
      })
      vi.advanceTimersByTime(4000)
      expect(await deleted.promise).toBe(true)
      expect(await getDb().prepare('SELECT 1 FROM users WHERE id=?').get(user.id)).toBeUndefined()
      expect(await getDb().prepare('SELECT 1 FROM account_deletion_requests WHERE user_id=?').get(user.id)).toBeUndefined()
      expect(wsServerMocks.closeUserConnections).toHaveBeenCalledWith(user.id)
    } finally {
      release.resolve()
      await drained.promise
    }
  })

  it('keeps account deletion pending when another worker owns the deletion claim', async () => {
    const { InvalidationStore } = await import('../invalidation')
    const user = await createLocalUserForTests('delete_claim', 'password123')
    const token = await createSession(user.id)
    if (!token) throw new Error('Expected a session token')
    const heldClaim = Promise.withResolvers<NonNullable<Awaited<ReturnType<typeof claimPendingAccountDeletion>>>>()
    const originalBegin = InvalidationStore.prototype.begin
    vi.spyOn(InvalidationStore.prototype, 'begin').mockImplementationOnce(async function (this: InstanceType<typeof InvalidationStore>, ...args) {
      const operation = await originalBegin.apply(this, args)
      const claim = await claimPendingAccountDeletion(user.id)
      if (!claim) throw new Error('Expected the competing worker to claim deletion')
      heldClaim.resolve(claim)
      return operation
    })
    const res = await requestJson('DELETE', '/api/auth/account', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    const claim = await heldClaim.promise
    expect(res).toMatchObject({ status: 202, json: { ok: true, pending: true, operationId: expect.any(String) } })
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=;`)
    expect(await validateSession(token)).toBeNull()
    expect(await new InvalidationStore(getDb()).latest('user', user.id)).toMatchObject({ pending: false })
    expect(await getDb().prepare('SELECT claim_token, last_error_code FROM account_deletion_requests WHERE user_id=?').get(user.id))
      .toEqual({ claim_token: claim.token, last_error_code: null })
    expect(await claimPendingAccountDeletion(user.id)).toBeNull()
    expect(await finishAccountDeletion(claim)).toBe(true)
    expect(await getDb().prepare('SELECT 1 FROM users WHERE id=?').get(user.id)).toBeUndefined()
    expect(await getDb().prepare('SELECT 1 FROM account_deletion_requests WHERE user_id=?').get(user.id)).toBeUndefined()
    expect(wsServerMocks.closeUserConnections).toHaveBeenCalledWith(user.id)
  })

  it('deletes an unsubmitted local bug report draft without GitHub delivery', async () => {
    const user = await createLocalUserForTests('delete_draft', 'password123', 'Delete Draft')
    const token = (await createSession(user.id))
    const now = Date.now()
    ;(await getDb().prepare(`
      INSERT INTO game_contexts (
        room_id, lifecycle, phase, replay_status, created_at, updated_at
      ) VALUES (?, 'completed', NULL, 'available', ?, ?)
    `).run('draft-room', now, now))
    ;(await getDb().prepare(`
      INSERT INTO bug_reports (
        submission_id, reporter_user_id, room_id, phenomenon, player_index, lifecycle, room_version, step_no, frame_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 0, 'completed', 1, 1, 'test-hash', 1, 1)
    `).run('draft-submission', user.id, 'draft-room', 'The game froze'))

    const res = await requestJson('DELETE', '/api/auth/account', undefined, {
      Cookie: `${authCookieNames().session}=${token}`,
    })

    expect(res.status).toBe(200)
    expect(
      ((await getDb().prepare('SELECT COUNT(*) AS n FROM bug_reports').get()) as { n: number }).n,
    ).toBe(0)
    expect(
      ((await getDb().prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').get(user.id)) as { n: number }).n,
    ).toBe(0)
  })

  it('keeps an imported-only reporter pending until its public identity can be anonymized', async () => {
    const user = await createLocalUserForTests('historical_delete', 'password123', 'Historical Delete')
    const token = await createSession(user.id)
    await getDb().prepare(`INSERT INTO bug_report_feedback_subjects(submission_id,source,reporter_user_id,github_issue_number,import_audit)
      VALUES('11111111-1111-4111-8111-111111111111','historical',?,1465,'{}')`).run(user.id)
    const result = await requestJson('DELETE', '/api/auth/account', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    expect(result).toMatchObject({ status: 202, json: { ok: true, pending: true } })
    expect(await validateSession(token)).toBeNull()
    expect(await getDb().prepare('SELECT last_error_code FROM account_deletion_requests WHERE user_id=?').get(user.id)).toEqual({ last_error_code: 'bug_report_deletion_failed' })
    expect(await getDb().prepare('SELECT reporter_user_id FROM bug_report_feedback_subjects WHERE github_issue_number=1465').get()).toEqual({ reporter_user_id: user.id })
  })

  it('persists and disables account deletion while GitHub cleanup is unavailable', async () => {
    const user = await createLocalUserForTests('delete_pending', 'password123', 'Delete Pending')
    ;(await linkIdentity(user.id, {
      provider: 'github',
      providerUserId: 'gh-delete-pending',
      emailVerified: true,
    }))
    const token = (await createSession(user.id))
    const now = Date.now()
    ;(await getDb().prepare(`
      INSERT INTO game_contexts (
        room_id, lifecycle, phase, replay_status, created_at, updated_at
      ) VALUES (?, 'completed', NULL, 'available', ?, ?)
    `).run('pending-room', now, now))
    ;(await getDb().prepare(`
      INSERT INTO bug_reports (
        submission_id, reporter_user_id, room_id, github_issue_number,
        submitted_at, phenomenon, status, updated_at, player_index, lifecycle, room_version, step_no, frame_hash, created_at
      ) VALUES (?, ?, ?, 7, ?, ?, 'submitted', ?, 0, 'completed', 1, 1, 'test-hash', 1)
    `).run(
      'pending-submission',
      user.id,
      'pending-room',
      now,
      'The game froze',
      now,
    ))
    ;(await getDb().prepare(`
      INSERT INTO issue_submission_connections (user_id, updated_at, github_user_id, access_token_ciphertext, access_token_nonce, access_token_tag, key_id, access_token_expires_at, created_at)
      VALUES (?, ?, 'gh-delete-pending', 'ciphertext', 'nonce', 'tag', 'test', 9999999999999, 1)
    `).run(user.id, now))

    const res = await requestJson('DELETE', '/api/auth/account', undefined, {
      Cookie: `${authCookieNames().session}=${token}`,
    })

    expect(res.status).toBe(202)
    expect(res.json).toMatchObject({ ok: true, pending: true, operationId: expect.any(String) })
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=;`)
    expect((await validateSession(token))).toBeNull()
    expect((await createSession(user.id))).toBeNull()
    expect((await findIdentity('github', 'gh-delete-pending'))).toBeNull()
    expect((await getDb().prepare(`
      SELECT last_error_code FROM account_deletion_requests WHERE user_id = ?
    `).get(user.id))).toEqual({ last_error_code: 'bug_report_deletion_failed' })
    expect((await getDb().prepare(`
      SELECT revoked_at FROM issue_submission_connections WHERE user_id = ?
    `).get(user.id))).toMatchObject({ revoked_at: expect.any(Number) })
    expect((await getDb().prepare(`
      SELECT reporter_user_id, phenomenon
      FROM bug_reports WHERE submission_id = 'pending-submission'
    `).get())).toEqual({
      reporter_user_id: user.id,
      phenomenon: null,
    })
  })

  it('uses cross-site cookie attributes for production frontend and backend origins', async () => {
    process.env.NODE_ENV = 'production'
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example'
    process.env.PUBLIC_API_BASE = 'https://api.example'
    await createLocalUserForTests('crosscookie', 'password123', 'Cross Cookie')
    const res = await requestJson(
      'POST',
      '/api/auth/login',
      { username: 'crosscookie', password: 'password123' },
      { Origin: 'https://frontend.example' },
    )

    expect(res.status).toBe(200)
    expect(res.headers['Set-Cookie']).toContain('SameSite=None')
    expect(res.headers['Set-Cookie']).toContain('Secure')
    expect(res.headers['Set-Cookie']).toContain('Partitioned')
  })

  it('keeps same-site production cookies on SameSite=Lax', async () => {
    process.env.NODE_ENV = 'production'
    process.env.PUBLIC_APP_ORIGIN = 'https://app.example'
    process.env.PUBLIC_API_BASE = 'https://app.example'
    await createLocalUserForTests('samecookie', 'password123', 'Same Cookie')
    const res = await requestJson(
      'POST',
      '/api/auth/login',
      { username: 'samecookie', password: 'password123' },
      { Origin: 'https://app.example' },
    )

    expect(res.status).toBe(200)
    expect(res.headers['Set-Cookie']).toContain('SameSite=Lax')
    expect(res.headers['Set-Cookie']).toContain('Secure')
    expect(res.headers['Set-Cookie']).not.toContain('Partitioned')
  })

  it('rejects production authentication without a configured API origin', async () => {
    process.env.NODE_ENV = 'production'
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example'
    await createLocalUserForTests('reqcookie', 'password123', 'Request Cookie')
    const res = await requestJson(
      'POST',
      '/api/auth/login',
      { username: 'reqcookie', password: 'password123' },
      { Host: 'api.example', 'X-Forwarded-Proto': 'https', Origin: 'https://frontend.example' },
    )

    expect(res.status).toBe(403)
    expect(res.headers['Set-Cookie']).toBeUndefined()
  })

  it('rejects production authentication on HTTP configuration', async () => {
    process.env.NODE_ENV = 'production'
    process.env.PUBLIC_APP_ORIGIN = 'http://frontend.example:5173'
    await createLocalUserForTests('httpcookie', 'password123', 'HTTP Cookie')
    const res = await requestJson(
      'POST',
      '/api/auth/login',
      { username: 'httpcookie', password: 'password123' },
      { Host: 'frontend.example:5175', 'X-Forwarded-Proto': 'http', Origin: 'http://frontend.example:5173' },
    )

    expect(res.status).toBe(403)
    expect(res.headers['Set-Cookie']).toBeUndefined()
  })

  it('password registration creates an unverified user and sends verification mail', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'open'
    process.env.EMAIL_DELIVERY = 'log'
    process.env.PUBLIC_API_BASE = 'https://api.example'

    const res = await requestJson('POST', '/api/auth/register', {
      username: 'routeuser',
      email: 'route@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })

    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ ok: true, status: 'verification_required' })
    expect(res.headers['Set-Cookie']).toBeUndefined()

    const user = (await getDb().prepare('SELECT id, email_verified_at FROM users WHERE username = ?').get('routeuser')) as {
      id: string
      email_verified_at: number | null
    }
    expect(user.email_verified_at).toBeNull()
    const tokenRow = (await getDb().prepare('SELECT user_id FROM email_verification_tokens').get()) as { user_id: string }
    expect(tokenRow.user_id).toBe(user.id)
  })

  it('returns email_delivery_failed when registration email delivery throws', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'open'
    process.env.EMAIL_DELIVERY = 'broken'

    const res = await requestJson('POST', '/api/auth/register', {
      username: 'routefail',
      email: 'routefail@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })

    expect(res.status).toBe(500)
    expect(res.json).toMatchObject({ ok: false, code: 'email_delivery_failed' })
  })

  it('email verification activates the account without replacing the browser session', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'open'
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'

    const created = await registerPasswordUser({
      username: 'verifyroute',
      email: 'verifyroute@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const token = (await createEmailVerificationToken(created.userId))

    const res = await requestJson('GET', `/api/auth/verify-email?token=${encodeURIComponent(token)}`)

    expect(res.status).toBe(302)
    expect(res.headers.Location).toBe('https://frontend.example/open-agricola/?page=login')
    expect(res.headers['Set-Cookie']).toBeUndefined()
    const verified = (await getDb().prepare('SELECT email_verified_at FROM users WHERE id = ?').get(created.userId)) as {
      email_verified_at: number | null
    }
    expect(verified.email_verified_at).toBeTypeOf('number')
    expect(verified.email_verified_at).toBeGreaterThan(0)
    await expect(login('verifyroute', 'password123')).resolves.toMatchObject({ ok: true })
  })

  it('redirects invalid email verification links to a handled login auth error', async () => {
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'

    const res = await requestJson('GET', '/api/auth/verify-email?token=bad-token')

    expect(res.status).toBe(302)
    expect(res.headers.Location).toBe('https://frontend.example/open-agricola/?page=login&authError=invalid_or_expired_token')
    expect(res.headers['Set-Cookie']).toBeUndefined()
  })

  it('requires and consumes invite for invite-only password registration', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    process.env.EMAIL_DELIVERY = 'log'
    const admin = await createLocalUserForTests('invite_password_admin', 'password123', 'Invite Admin')
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))

    const missing = await requestJson('POST', '/api/auth/register', {
      username: 'missinginvite',
      email: 'missinginvite@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })
    expect(missing.status).toBe(400)
    expect(missing.json).toMatchObject({ ok: false, code: 'invalid_invite' })

    const created = await requestJson('POST', '/api/auth/register', {
      username: 'invitedpassword',
      email: 'invitedpassword@example.com',
      password: 'password123',
      confirmPassword: 'password123',
      inviteCode: invite.code,
    })
    expect(created.status).toBe(200)

    const user = (await getDb().prepare('SELECT id FROM users WHERE username = ?').get('invitedpassword')) as { id: string }
    const row = (await getDb().prepare('SELECT used_by, used_at FROM account_invites WHERE id = ?').get(invite.id)) as {
      used_by: string
      used_at: number
    }
    expect(row.used_by).toBe(user.id)
    expect(row.used_at).toBeGreaterThan(0)
  })

  it('rolls back password registration when verification email delivery fails', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    process.env.PUBLIC_API_BASE = 'https://api.example'
    const admin = await createLocalUserForTests('rollback_admin', 'password123', 'Rollback Admin')
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))
    const sendEmailSpy = vi.spyOn(emailModule, 'sendEmail')
      .mockRejectedValueOnce(new Error('resend down'))
      .mockResolvedValueOnce()

    const failed = await requestJson('POST', '/api/auth/register', {
      username: 'retryregister',
      email: 'retryregister@example.com',
      password: 'password123',
      confirmPassword: 'password123',
      inviteCode: invite.code,
    })
    expect(failed.status).toBe(500)
    expect(failed.json).toMatchObject({ ok: false, code: 'email_delivery_failed' })
    expect((await getDb().prepare('SELECT id FROM users WHERE username = ?').get('retryregister'))).toBeUndefined()
    expect((await getDb().prepare('SELECT id FROM users WHERE email = ?').get('retryregister@example.com'))).toBeUndefined()
    expect(((await getDb().prepare('SELECT COUNT(*) AS count FROM email_verification_tokens').get()) as { count: number }).count).toBe(0)
    const releasedInvite = (await getDb().prepare('SELECT used_by, used_at, use_count FROM account_invites WHERE id = ?').get(invite.id)) as {
      used_by: string | null
      used_at: number | null
      use_count: number
    }
    expect(releasedInvite.used_by).toBeNull()
    expect(releasedInvite.used_at).toBeNull()
    expect(releasedInvite.use_count).toBe(0)

    const retried = await requestJson('POST', '/api/auth/register', {
      username: 'retryregister',
      email: 'retryregister@example.com',
      password: 'password123',
      confirmPassword: 'password123',
      inviteCode: invite.code,
    })
    expect(retried.status).toBe(200)
    expect(sendEmailSpy).toHaveBeenCalledTimes(2)
    const user = (await getDb().prepare('SELECT id FROM users WHERE username = ?').get('retryregister')) as { id: string }
    const usedInvite = (await getDb().prepare('SELECT used_by, used_at FROM account_invites WHERE id = ?').get(invite.id)) as {
      used_by: string | null
      used_at: number | null
    }
    expect(usedInvite.used_by).toBe(user.id)
    expect(usedInvite.used_at).toBeGreaterThan(0)
  })

  it('rolls back the matching reusable invite use without clearing a later registration', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    process.env.PUBLIC_API_BASE = 'https://api.example'
    const admin = await createLocalUserForTests('interleaved_admin', 'password123', 'Admin')
    const invite = (await createInvite(admin.id, {
      code: 'INTERLEAVED-TWO', expiresAt: Date.now() + 86_400_000, maxUses: 2,
    }))
    let markFirstEmailStarted!: () => void
    const firstEmailStarted = new Promise<void>(resolve => { markFirstEmailStarted = resolve })
    let rejectFirstEmail!: (error: Error) => void
    const pendingFirstEmail = new Promise<void>((_resolve, reject) => { rejectFirstEmail = reject })
    vi.spyOn(emailModule, 'sendEmail')
      .mockImplementationOnce(() => {
        markFirstEmailStarted()
        return pendingFirstEmail
      })
      .mockResolvedValueOnce()

    const firstRegistration = requestJson('POST', '/api/auth/register', {
      username: 'interleaveda',
      email: 'interleaveda@example.com',
      password: 'password123',
      confirmPassword: 'password123',
      inviteCode: invite.code,
    })
    await firstEmailStarted

    const secondRegistration = await requestJson('POST', '/api/auth/register', {
      username: 'interleavedb',
      email: 'interleavedb@example.com',
      password: 'password123',
      confirmPassword: 'password123',
      inviteCode: invite.code,
    })
    expect(secondRegistration.status).toBe(200)
    const secondUser = (await getDb().prepare('SELECT id FROM users WHERE username = ?').get('interleavedb')) as { id: string }

    rejectFirstEmail(new Error('first delivery failed'))
    const failedFirstRegistration = await firstRegistration
    expect(failedFirstRegistration.status).toBe(500)
    expect((await getDb().prepare('SELECT id FROM users WHERE username = ?').get('interleaveda'))).toBeUndefined()
    expect((await getDb().prepare('SELECT id FROM users WHERE username = ?').get('interleavedb'))).toEqual(secondUser)
    const row = (await getDb().prepare(`
      SELECT use_count, used_by, used_at FROM account_invites WHERE id = ?
    `).get(invite.id)) as { use_count: number; used_by: string | null; used_at: number | null }
    expect(row.use_count).toBe(1)
    expect(row.used_by).toBe(secondUser.id)
    expect(row.used_at).toBeGreaterThan(0)
  })

  it('resends verification mail only for existing unverified accounts', async () => {
    process.env.EMAIL_DELIVERY = 'log'
    process.env.PUBLIC_API_BASE = 'https://api.example'
    const created = await registerPasswordUser({
      username: 'resendroute',
      email: 'resendroute@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })
    expect(created.ok).toBe(true)

    const firstSentAt = ((await getDb()
      .prepare('SELECT email_verification_sent_at FROM users WHERE username = ?')
      .get('resendroute')) as { email_verification_sent_at: number | null }).email_verification_sent_at

    const resend = await requestJson('POST', '/api/auth/resend-verification', {
      email: 'resendroute@example.com',
    })
    expect(resend.status).toBe(200)
    expect(resend.json).toMatchObject({ ok: true })

    const afterResend = (await getDb().prepare(`
      SELECT email_verified_at, email_verification_sent_at
      FROM users
      WHERE username = ?
    `).get('resendroute')) as {
      email_verified_at: number | null
      email_verification_sent_at: number | null
    }
    expect(afterResend.email_verified_at).toBeNull()
    expect(afterResend.email_verification_sent_at).toBeGreaterThan(firstSentAt ?? 0)

    const unknown = await requestJson('POST', '/api/auth/resend-verification', {
      email: 'missing@example.com',
    })
    expect(unknown.status).toBe(200)
    expect(unknown.json).toMatchObject({ ok: true })
  })

  it('returns generic success when resending verification for an already verified account', async () => {
    process.env.EMAIL_DELIVERY = 'log'
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'
    const created = await registerPasswordUser({
      username: 'verifiedresend',
      email: 'verifiedresend@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return

    const token = (await createEmailVerificationToken(created.userId))
    const verified = await requestJson('GET', `/api/auth/verify-email?token=${encodeURIComponent(token)}`)
    expect(verified.status).toBe(302)

    const resend = await requestJson('POST', '/api/auth/resend-verification', {
      email: 'verifiedresend@example.com',
    })
    expect(resend.status).toBe(200)
    expect(resend.json).toMatchObject({ ok: true })
  })

  it('rate limits repeated register requests', async () => {
    const previous = process.env.DISABLE_RATE_LIMIT
    delete process.env.DISABLE_RATE_LIMIT
    process.env.ACCOUNT_REGISTRATION_POLICY = 'open'
    try {
      for (let attempt = 0; attempt < 10; attempt++) {
        const res = await requestJson(
          'POST',
          '/api/auth/register',
          {},
          { 'X-Forwarded-For': '198.51.100.10' },
        )
        expect(res.status).toBe(400)
      }

      const limited = await requestJson(
        'POST',
        '/api/auth/register',
        {},
        { 'X-Forwarded-For': '198.51.100.10' },
      )
      expect(limited.status).toBe(429)
      expect(limited.json).toMatchObject({ ok: false, code: 'rate_limited' })
    } finally {
      if (previous === undefined) delete process.env.DISABLE_RATE_LIMIT
      else process.env.DISABLE_RATE_LIMIT = previous
    }
  })

  it('rate limits repeated resend-verification requests', async () => {
    const previous = process.env.DISABLE_RATE_LIMIT
    delete process.env.DISABLE_RATE_LIMIT
    try {
      for (let attempt = 0; attempt < 10; attempt++) {
        const res = await requestJson(
          'POST',
          '/api/auth/resend-verification',
          {},
          { 'X-Forwarded-For': '198.51.100.11' },
        )
        expect(res.status).toBe(400)
      }

      const limited = await requestJson(
        'POST',
        '/api/auth/resend-verification',
        {},
        { 'X-Forwarded-For': '198.51.100.11' },
      )
      expect(limited.status).toBe(429)
      expect(limited.json).toMatchObject({ ok: false, code: 'rate_limited' })
    } finally {
      if (previous === undefined) delete process.env.DISABLE_RATE_LIMIT
      else process.env.DISABLE_RATE_LIMIT = previous
    }
  })

  describe('password reset', () => {
    const resetLinkPrefix = 'https://frontend.example/open-agricola/?page=reset-password#passwordResetToken='

    beforeEach(() => {
      process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'
    })

    async function createEmailUser(username: string, email: string, verified: boolean): Promise<string> {
      const created = await registerPasswordUser({ username, email, password: 'oldpassword', confirmPassword: 'oldpassword' })
      if (!created.ok) throw new Error(created.error)
      if (verified) {
        await getDb().prepare('UPDATE users SET email_verified_at = ? WHERE id = ?').run(Date.now(), created.userId)
      }
      return created.userId
    }

    function captureResetMail() {
      return vi.spyOn(emailModule, 'sendEmail').mockResolvedValue(undefined)
    }

    function resetTokenFrom(spy: ReturnType<typeof captureResetMail>, call = 0): string {
      const text = spy.mock.calls[call]![0].text
      const link = text.match(/https:\/\/\S+/)![0]
      expect(link.startsWith(resetLinkPrefix)).toBe(true)
      return decodeURIComponent(link.slice(resetLinkPrefix.length))
    }

    it('mails a link for a username, then replaces the password, revokes sessions and signs in', async () => {
      const userId = await createEmailUser('resetuser', 'resetuser@example.com', true)
      const oldSessions = [await createSession(userId), await createSession(userId)]
      const mail = captureResetMail()

      const requested = await requestJson('POST', '/api/auth/password-reset/request', { identifier: ' ResetUser ' })
      expect(requested).toMatchObject({ status: 200, json: { ok: true } })
      expect(mail).toHaveBeenCalledTimes(1)
      expect(mail.mock.calls[0]![0]).toMatchObject({ to: 'resetuser@example.com', subject: 'Reset your Open Agricola password' })
      const token = resetTokenFrom(mail)

      const mismatch = await requestJson('POST', '/api/auth/password-reset/complete', {
        token, password: 'newpassword', confirmPassword: 'different1',
      })
      expect(mismatch).toMatchObject({ status: 400, json: { ok: false, code: 'password_mismatch' } })
      const short = await requestJson('POST', '/api/auth/password-reset/complete', {
        token, password: 'short', confirmPassword: 'short',
      })
      expect(short).toMatchObject({ status: 400, json: { ok: false, code: 'invalid_password' } })

      const reset = await requestJson('POST', '/api/auth/password-reset/complete', {
        token, password: 'newpassword', confirmPassword: 'newpassword',
      })
      expect(reset).toMatchObject({ status: 200, json: { ok: true, user: { id: userId, username: 'resetuser', emailVerified: true } } })
      expect(reset.json.token).toBeUndefined()
      expect(reset.headers['Cache-Control']).toBe('no-store')
      expect(wsServerMocks.closeUserConnections).toHaveBeenCalledWith(userId)
      for (const session of oldSessions) await expect(validateSession(session!)).resolves.toBeNull()
      const cookie = cookiePairFromSetCookie(reset.headers['Set-Cookie'], authCookieNames().session)
      const me = await requestJson('GET', '/api/auth/me', undefined, { Cookie: cookie })
      expect(me).toMatchObject({ status: 200, json: { ok: true, user: { id: userId } } })

      await expect(login('resetuser', 'oldpassword')).resolves.toMatchObject({ ok: false, code: 'invalid_login' })
      await expect(login('resetuser', 'newpassword')).resolves.toMatchObject({ ok: true })

      const reused = await requestJson('POST', '/api/auth/password-reset/complete', {
        token, password: 'thirdpassword', confirmPassword: 'thirdpassword',
      })
      expect(reused).toMatchObject({ status: 400, json: { ok: false, code: 'password_reset_token_invalid' } })
      expect(reused.headers['Set-Cookie']).toBeUndefined()
    })

    it('keeps a password login that verified the replaced password from outliving the reset', async () => {
      const userId = await createEmailUser('racelogin', 'racelogin@example.com', true)
      const passwordHash = async () => ((await getDb().prepare('SELECT password_hash FROM users WHERE id = ?').get(userId)) as { password_hash: string }).password_hash
      const sessionTokens = async () => ((await getDb().prepare('SELECT token FROM sessions WHERE user_id = ?').all(userId)) as { token: string }[]).map(row => row.token)
      const mail = captureResetMail()
      const reset = async (identifier: string, call: number, password: string) => {
        await requestJson('POST', '/api/auth/password-reset/request', { identifier })
        return await requestJson('POST', '/api/auth/password-reset/complete', { token: resetTokenFrom(mail, call), password, confirmPassword: password })
      }

      // The login verified the old hash, then the reset committed before the session was issued.
      const verifiedBeforeFirstReset = await passwordHash()
      expect((await reset('racelogin', 0, 'newpassword')).status).toBe(200)
      await expect(createSession(userId, verifiedBeforeFirstReset)).resolves.toBeNull()
      expect(await sessionTokens()).toHaveLength(1)

      // Overlapping in either order, only the reset's own session survives.
      await getDb().prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(userId)
      const verifiedBeforeSecondReset = await passwordHash()
      const [, second] = await Promise.all([createSession(userId, verifiedBeforeSecondReset), reset('racelogin@example.com', 1, 'thirdpassword')])
      expect(second.status).toBe(200)
      expect(await sessionTokens()).toEqual([decodeURIComponent(cookiePairFromSetCookie(second.headers['Set-Cookie'], authCookieNames().session).split('=')[1]!)])
    })

    it('keeps an overlapping password change from overwriting the reset password', async () => {
      const userId = await createEmailUser('racechange', 'racechange@example.com', true)
      const mail = captureResetMail()
      await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'racechange' })
      const token = resetTokenFrom(mail)

      const [changed, reset] = await Promise.all([
        changePassword(userId, 'oldpassword', 'changedpassword'),
        requestJson('POST', '/api/auth/password-reset/complete', { token, password: 'resetpassword', confirmPassword: 'resetpassword' }),
      ])
      expect(reset.status).toBe(200)
      // Whichever order the writes land in, the recovered password is the one that holds.
      expect([null, 'Current password is incorrect']).toContain(changed)
      await expect(login('racechange', 'resetpassword')).resolves.toMatchObject({ ok: true })
      await expect(login('racechange', 'changedpassword')).resolves.toMatchObject({ ok: false, code: 'invalid_login' })
      await expect(changePassword(userId, 'oldpassword', 'changedpassword')).resolves.toBe('Current password is incorrect')
    })

    it('waits for a replacement-link request holding the user instead of deadlocking on its token', async () => {
      const userId = await createEmailUser('racelock', 'racelock@example.com', true)
      const mail = captureResetMail()
      await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'racelock' })
      const token = resetTokenFrom(mail)

      // Hold the user the way requestPasswordReset() does, then supersede the token once completion waits on it.
      let userLocked!: () => void
      let supersede!: () => void
      const locked = new Promise<void>(resolve => { userLocked = resolve })
      const proceed = new Promise<void>(resolve => { supersede = resolve })
      const request = getDb().transaction(async () => {
        await getDb().prepare('SELECT id FROM users WHERE id = ? FOR UPDATE').get(userId)
        userLocked()
        await proceed
        await getDb().prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(Date.now(), userId)
      })()
      await locked
      const completion = requestJson('POST', '/api/auth/password-reset/complete', { token, password: 'newpassword', confirmPassword: 'newpassword' })
      await vi.waitFor(async () => {
        const waiting = await getDb().prepare(`
          SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%FOR UPDATE%'
        `).get()
        expect(waiting).toBeDefined()
      }, { timeout: 5_000, interval: 20 })
      supersede()

      await expect(request).resolves.toBeUndefined()
      await expect(completion).resolves.toMatchObject({ status: 400, json: { ok: false, code: 'password_reset_token_invalid' } })
      await expect(login('racelock', 'oldpassword')).resolves.toMatchObject({ ok: true })
    })

    it('accepts an email identifier and verifies an unverified email on reset', async () => {
      const userId = await createEmailUser('unverifiedreset', 'unverified-reset@example.com', false)
      await expect(login('unverifiedreset', 'oldpassword')).resolves.toMatchObject({ ok: false, code: 'email_not_verified' })
      const mail = captureResetMail()

      const requested = await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'Unverified-Reset@Example.com' })
      expect(requested).toMatchObject({ status: 200, json: { ok: true } })
      expect(mail.mock.calls[0]![0].to).toBe('unverified-reset@example.com')

      const reset = await requestJson('POST', '/api/auth/password-reset/complete', {
        token: resetTokenFrom(mail), password: 'newpassword', confirmPassword: 'newpassword',
      })
      expect(reset.status).toBe(200)
      const row = await getDb().prepare('SELECT email_verified_at FROM users WHERE id = ?').get(userId) as { email_verified_at: number | null }
      expect(row.email_verified_at).toBeGreaterThan(0)
      await expect(login('unverifiedreset', 'newpassword')).resolves.toMatchObject({ ok: true })
    })

    it('answers unknown, OAuth-only and deletion-pending accounts with the same success and no mail', async () => {
      await createLocalUserForTests('oauthonly', 'password123')
      const deletingId = await createEmailUser('deletingreset', 'deleting-reset@example.com', true)
      await requestAccountDeletion(deletingId)
      const mail = captureResetMail()

      for (const identifier of ['nobody', 'nobody@example.com', 'oauthonly', 'deletingreset', 'deleting-reset@example.com']) {
        const res = await requestJson('POST', '/api/auth/password-reset/request', { identifier })
        expect(res).toMatchObject({ status: 200, json: { ok: true } })
      }
      expect(mail).not.toHaveBeenCalled()
      const count = await getDb().prepare('SELECT COUNT(*)::int AS count FROM password_reset_tokens').get() as { count: number }
      expect(count.count).toBe(0)
    })

    it('rejects a link once account deletion is requested', async () => {
      const userId = await createEmailUser('deleteafterlink', 'delete-after-link@example.com', true)
      const mail = captureResetMail()
      await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'deleteafterlink' })
      await requestAccountDeletion(userId)

      const reset = await requestJson('POST', '/api/auth/password-reset/complete', {
        token: resetTokenFrom(mail), password: 'newpassword', confirmPassword: 'newpassword',
      })
      expect(reset).toMatchObject({ status: 400, json: { ok: false, code: 'password_reset_token_invalid' } })
      expect(reset.headers['Set-Cookie']).toBeUndefined()
    })

    it('throttles repeat mail per account and lets a newer link supersede the older one', async () => {
      const userId = await createEmailUser('cooldownreset', 'cooldown-reset@example.com', true)
      const mail = captureResetMail()

      await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'cooldownreset' })
      const throttled = await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'cooldown-reset@example.com' })
      expect(throttled).toMatchObject({ status: 200, json: { ok: true } })
      expect(mail).toHaveBeenCalledTimes(1)
      const first = resetTokenFrom(mail, 0)

      await getDb().prepare('UPDATE password_reset_tokens SET created_at = created_at - ? WHERE user_id = ?').run(3 * 60_000, userId)
      await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'cooldownreset' })
      expect(mail).toHaveBeenCalledTimes(2)
      const second = resetTokenFrom(mail, 1)

      const stale = await requestJson('POST', '/api/auth/password-reset/complete', {
        token: first, password: 'newpassword', confirmPassword: 'newpassword',
      })
      expect(stale).toMatchObject({ status: 400, json: { code: 'password_reset_token_invalid' } })
      const fresh = await requestJson('POST', '/api/auth/password-reset/complete', {
        token: second, password: 'newpassword', confirmPassword: 'newpassword',
      })
      expect(fresh.status).toBe(200)
    })

    it('rejects expired and unknown links without changing the password', async () => {
      const userId = await createEmailUser('expiredreset', 'expired-reset@example.com', true)
      const mail = captureResetMail()
      await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'expiredreset' })
      await getDb().prepare('UPDATE password_reset_tokens SET expires_at = ? WHERE user_id = ?').run(Date.now() - 1, userId)

      for (const token of [resetTokenFrom(mail), 'not-a-real-token']) {
        const res = await requestJson('POST', '/api/auth/password-reset/complete', {
          token, password: 'newpassword', confirmPassword: 'newpassword',
        })
        expect(res).toMatchObject({ status: 400, json: { ok: false, code: 'password_reset_token_invalid' } })
      }
      await expect(login('expiredreset', 'oldpassword')).resolves.toMatchObject({ ok: true })
    })

    it('reports delivery failure without leaving a usable link or a cooldown', async () => {
      await createEmailUser('failedreset', 'failed-reset@example.com', true)
      const mail = vi.spyOn(emailModule, 'sendEmail').mockRejectedValueOnce(new Error('provider down'))

      const failed = await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'failedreset' })
      expect(failed).toMatchObject({ status: 500, json: { ok: false, code: 'password_reset_delivery_failed' } })
      const count = await getDb().prepare('SELECT COUNT(*)::int AS count FROM password_reset_tokens').get() as { count: number }
      expect(count.count).toBe(0)

      mail.mockResolvedValue(undefined)
      const retried = await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'failedreset' })
      expect(retried).toMatchObject({ status: 200, json: { ok: true } })
      expect(mail).toHaveBeenCalledTimes(2)
    })

    it('validates request bodies and rate limits by client address', async () => {
      const missing = await requestJson('POST', '/api/auth/password-reset/request', { identifier: '  ' })
      expect(missing).toMatchObject({ status: 400, json: { code: 'missing_fields' } })
      const incomplete = await requestJson('POST', '/api/auth/password-reset/complete', { token: 'x', password: 'newpassword' })
      expect(incomplete).toMatchObject({ status: 400, json: { code: 'missing_fields' } })

      delete process.env.DISABLE_RATE_LIMIT
      for (const path of ['/api/auth/password-reset/request', '/api/auth/password-reset/complete']) {
        const headers = { 'X-Forwarded-For': path.endsWith('request') ? '198.51.100.12' : '198.51.100.13' }
        for (let attempt = 0; attempt < 10; attempt++) {
          expect((await requestJson('POST', path, {}, headers)).status).toBe(400)
        }
        const limited = await requestJson('POST', path, {}, headers)
        expect(limited).toMatchObject({ status: 429, json: { ok: false, code: 'rate_limited' } })
      }
    })
  })

  it('me reads oa_session cookie', async () => {
    const user = await createLocalUserForTests('meuser', 'password123', 'Me User')
    const token = (await createSession(user.id))
    const res = await requestJson('GET', '/api/auth/me', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    expect(res.status).toBe(200)
    expect((res.json.user as { username: string }).username).toBe('meuser')
  })

  it.each(['raw', 'compressed'] as const)('my-rooms flags rooms waiting on the caller and sorts them first (%s)', async encoding => {
    const user = await createLocalUserForTests('lobbyuser', 'password123', 'Lobby User')
    const token = (await createSession(user.id))
    const db = getDb()
    const insertRoom = db.prepare(`
      INSERT INTO rooms (id, created_by, state_json, max_players, status, created_at, updated_at)
      VALUES (?, ?, ?, 2, ?, ?, ?)
    `)
    const insertPlayer = db.prepare(
      'INSERT INTO room_players (room_id, user_id, player_index, joined_at) VALUES (?, ?, ?, ?)',
    )
    const { GameSession } = await import('../game/authoritative-session')
    const { serializeSessionSnapshot } = await import('../../shared/session/serialization')
    const { RoomHistoryStore } = await import('../game/persistence/room-history-store')
    const { stabilizeRandomHands } = await import('./_helpers/stabilize-random-hands')
    const game = new GameSession(563, undefined, { playerCount: 2 })
    const captured = (() => {
      try {
        stabilizeRandomHands(game.state.players)
        Object.assign(game.state.players[0]!.resources, { wood: 10, reed: 10 })
        game.loadState(game.state)
        expect(game.takeAction(0, 'farm-expansion').ok).toBe(true)
        return serializeSessionSnapshot(game.state, game)
      } finally {
        game.dispose()
      }
    })()
    const pendingFrame = captured.sessionCursor.engineStackCursor.frames.at(-1)!
    expect(pendingFrame).toBeDefined()
    const store = new RoomHistoryStore(db)
    const persisted = (
      state: Record<string, unknown>,
      frames: Array<{ ownerPlayerIndex: number }> = [],
    ) => {
      if (encoding === 'raw') return JSON.stringify({
        state,
        frame: state,
        sessionCursor: { engineStackCursor: { frames } },
      })
      const packed = store.prepare('my-rooms-fixture', {
        ...captured,
        state: { ...captured.state, ...state },
        sessionCursor: {
          ...captured.sessionCursor,
          engineStackCursor: {
            frames: frames.map(frame => ({ ...pendingFrame, ...frame })),
          },
        },
      })
      expect(JSON.parse(packed.json)).toMatchObject({ roomBodyEncoding: 'gzip-base64-v1' })
      return packed.json
    }
    ;(await insertRoom.run('room-their-turn', user.id, persisted({ phase: 'playing', currentPlayerIndex: 0 }), 'playing', 1, 600))
    ;(await insertPlayer.run('room-their-turn', user.id, 1, 1))
    ;(await insertRoom.run('room-my-turn', user.id, persisted({ phase: 'playing', currentPlayerIndex: 1 }), 'playing', 1, 100))
    ;(await insertPlayer.run('room-my-turn', user.id, 1, 1))
    ;(await insertRoom.run('room-waiting', user.id, null, 'waiting', 1, 500))
    ;(await insertPlayer.run('room-waiting', user.id, 0, 1))
    ;(await insertRoom.run('room-draft', user.id, persisted({ phase: 'draft', currentPlayerIndex: 0 }), 'playing', 1, 400))
    ;(await insertPlayer.run('room-draft', user.id, 0, 1))
    ;(await insertRoom.run('room-broken', user.id, '{not-json', 'playing', 1, 300))
    ;(await insertPlayer.run('room-broken', user.id, 0, 1))
    ;(await insertRoom.run('room-harvest', user.id, persisted({
      phase: 'playing',
      currentPlayerIndex: 0,
    }, [{ ownerPlayerIndex: 1 }]), 'playing', 1, 200))
    ;(await insertPlayer.run('room-harvest', user.id, 1, 1))
    ;(await insertRoom.run('room-gameover', user.id, persisted({
      phase: 'playing',
      currentPlayerIndex: 0,
      gameOver: true,
    }), 'playing', 1, 150))
    ;(await insertPlayer.run('room-gameover', user.id, 0, 1))

    const res = await requestJson('GET', '/api/lobby/my-rooms', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    expect(res.status).toBe(200)
    const rooms = res.json.rooms as Array<{ id: string; my_turn: number }>
    expect(rooms.map(r => r.id)).toEqual([
      'room-harvest', 'room-my-turn',
      'room-their-turn', 'room-waiting', 'room-draft', 'room-broken', 'room-gameover',
    ])
    expect(rooms.map(r => r.my_turn)).toEqual([1, 1, 0, 0, 0, 0, 0])
  })

  it('uses the same admin config for me and admin invite routes', async () => {
    process.env.ADMIN_USERS = 'admin'
    const admin = await createLocalUserForTests('admin', 'password123', 'Admin')
    const token = (await createSession(admin.id))

    const login = await requestJson('POST', '/api/auth/login', { username: 'admin', password: 'password123' })
    expect(login.status).toBe(200)
    expect(login.json).toMatchObject({ ok: true, user: { username: 'admin', isAdmin: true } })

    const me = await requestJson('GET', '/api/auth/me', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    expect(me.status).toBe(200)
    expect(me.json).toMatchObject({ ok: true, user: { username: 'admin', isAdmin: true } })

    const created = await requestJson(
      'POST',
      '/api/admin/invites',
      { expiresInDays: 7 },
      { Cookie: `${authCookieNames().session}=${token}` },
    )
    expect(created.status).toBe(200)
    expect(created.json).toMatchObject({ ok: true })
  })

  it('logout-all clears every session and clears the browser cookie', async () => {
    const user = await createLocalUserForTests('allout', 'password123', 'All Out')
    const one = (await createSession(user.id))
    const two = (await createSession(user.id))
    const res = await requestJson('POST', '/api/auth/logout-all', {}, { Cookie: `${authCookieNames().session}=${one}` })
    expect(res.status).toBe(200)
    expect((await validateSession(one))).toBeNull()
    expect((await validateSession(two))).toBeNull()
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=;`)
  })

  it('rejects cross-site cookie-backed mutation requests', async () => {
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example'
    const user = await createLocalUserForTests('csrfuser', 'password123', 'CSRF User')
    const one = (await createSession(user.id))
    const two = (await createSession(user.id))

    const rejected = await requestJson(
      'POST',
      '/api/auth/logout-all',
      {},
      { Cookie: `${authCookieNames().session}=${one}`, Origin: 'https://evil.example' },
    )

    expect(rejected.status).toBe(403)
    expect(rejected.json).toMatchObject({ ok: false, code: 'csrf_rejected' })
    expect((await validateSession(one))?.username).toBe('csrfuser')
    expect((await validateSession(two))?.username).toBe('csrfuser')

    const allowed = await requestJson(
      'POST',
      '/api/auth/logout-all',
      {},
      { Cookie: `${authCookieNames().session}=${one}`, Origin: 'https://frontend.example' },
    )

    expect(allowed.status).toBe(200)
    expect((await validateSession(one))).toBeNull()
    expect((await validateSession(two))).toBeNull()
  })

  it('completes onboarding from an oauth ticket and sets a session cookie', async () => {
    const ticket = (await createOnboardingTicket({
      provider: 'github',
      providerUserId: 'gh-new',
      providerLogin: 'new-gh',
      email: 'new@example.com',
      emailVerified: true,
      displayName: 'New GH',
    }))
    const res = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'newuser', displayName: 'New User', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )
    expect(res.status).toBe(200)
    expect((res.json.user as { username: string }).username).toBe('newuser')
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=`)
    expect((await findIdentity('github', 'gh-new'))?.userId).toBe((res.json.user as { id: string }).id)
  })

  it.each(['github', 'google'] as const)('completes %s onboarding without third-party cookies using a browser-bound ticket', async provider => {
    const verifier = 'ab'.repeat(32)
    const challenge = createHash('sha256').update(verifier).digest('hex')
    const ticket = await createOnboardingTicket({ provider, providerUserId: 'cookie-free', emailVerified: true }, undefined, undefined, challenge)
    const res = await requestJson('POST', '/api/auth/onboarding/complete', {
      ticket, verifier, username: 'cookiefree', password: 'password123', confirmPassword: 'password123',
    })
    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ ok: true, user: { username: 'cookiefree' } })
    expect(await findIdentity(provider, 'cookie-free')).toEqual({ userId: (res.json.user as { id: string }).id })
    expect(await getOnboardingTicket(ticket)).toBeNull()
  })

  it.each(['github', 'google'] as const)('hands off %s registration in a fragment with the initiating browser challenge', async provider => {
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'https://frontend.example/open-agricola/')
    const verifier = 'cd'.repeat(32)
    const challenge = createHash('sha256').update(verifier).digest('hex')
    const admin = await createLocalUserForTests('inviteadmin', 'password123', 'Admin')
    const invite = await createInvite(admin.id, { expiresAt: Date.now() + 60_000, maxUses: 1 })
    vi.stubEnv('ACCOUNT_REGISTRATION_POLICY', 'invite_only')
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce({ provider, providerUserId: 'handoff', emailVerified: true })
    const start = await requestJson('POST', `/api/auth/oauth/${provider}/start?intent=register&onboardingChallenge=${challenge}&inviteCode=${invite.code}&returnTo=%2F%3Fpage%3Dworkshop`)
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state')
    const callback = await requestJson('GET', `/api/auth/oauth/${provider}/callback?state=${state}&code=test-code`, undefined, { Cookie: startOAuthCookie(start) })
    const location = new URL(String(callback.headers.Location))
    const ticket = new URLSearchParams(location.hash.slice(1)).get('onboardingTicket')
    expect(ticket).toMatch(/^[\w-]{43}$/)
    expect(location.origin + location.pathname + location.search).toBe('https://frontend.example/open-agricola/?page=onboarding')
    expect(callback.headers['Cache-Control']).toBe('no-store')
    expect(callback.headers['Referrer-Policy']).toBe('no-referrer')
    expect(JSON.stringify(callback.headers['Set-Cookie'])).not.toContain(`${authCookieNames().onboarding}=`)
    if (!ticket) throw new Error('Missing onboarding handoff')
    expect(await getOnboardingTicket(ticket)).toMatchObject({ onboardingChallenge: challenge, inviteCodeHash: hashInviteCode(invite.code), returnTo: '/?page=workshop' })
    const complete = await requestJson('POST', '/api/auth/onboarding/complete', {
      ticket, verifier, username: 'handoffuser', password: 'password123', confirmPassword: 'password123',
    })
    expect(complete.status).toBe(200)
    expect(complete.json.returnTo).toBe('/?page=workshop')
    expect(await getDb().prepare('SELECT use_count FROM account_invites WHERE id = ?').get(invite.id)).toEqual({ use_count: 1 })
  })

  it('rejects a ticket from another browser without consuming it or falling back to a cookie', async () => {
    const verifier = 'ef'.repeat(32)
    const challenge = createHash('sha256').update(verifier).digest('hex')
    const ticket = await createOnboardingTicket({ provider: 'github', providerUserId: 'bound', emailVerified: true }, undefined, undefined, challenge)
    for (const wrongVerifier of [undefined, 123, 'wrong', 'ab'.repeat(32)]) {
      const response = await requestJson('POST', '/api/auth/onboarding/complete', {
        ticket, verifier: wrongVerifier, username: 'wrongbrowser', password: 'password123', confirmPassword: 'password123',
      }, { Cookie: `${authCookieNames().onboarding}=${ticket}` })
      expect(response.status).toBe(400)
      expect(response.json.code).toBe('oauth_onboarding_invalid')
      expect(await getOnboardingTicket(ticket)).not.toBeNull()
      expect(await findIdentity('github', 'bound')).toBeNull()
    }
  })

  it.each(['github', 'google'] as const)('requires the browser verifier for a bound %s ticket supplied as a cookie', async provider => {
    const verifier = 'ef'.repeat(32)
    const challenge = createHash('sha256').update(verifier).digest('hex')
    const ticket = await createOnboardingTicket({ provider, providerUserId: 'cookie-bound', emailVerified: true }, undefined, undefined, challenge)
    const credentials = { username: 'cookiebound', password: 'password123', confirmPassword: 'password123' }
    for (const wrongVerifier of [undefined, 123, 'wrong', 'ab'.repeat(32)]) {
      const response = await requestJson('POST', '/api/auth/onboarding/complete', { ...credentials, verifier: wrongVerifier }, { Cookie: `${authCookieNames().onboarding}=${ticket}` })
      expect(response.status).toBe(400)
      expect(response.json.code).toBe('oauth_onboarding_invalid')
      expect(await getOnboardingTicket(ticket)).not.toBeNull()
      expect(await findIdentity(provider, 'cookie-bound')).toBeNull()
    }
    const valid = await requestJson('POST', '/api/auth/onboarding/complete', { ...credentials, verifier }, { Cookie: `${authCookieNames().onboarding}=${ticket}` })
    expect(valid.status).toBe(200)
    expect(await findIdentity(provider, 'cookie-bound')).not.toBeNull()
    expect(await getOnboardingTicket(ticket)).toBeNull()
  })

  it('does not accept an unbound cookie ticket as an explicit handoff credential', async () => {
    const ticket = await createOnboardingTicket({ provider: 'github', providerUserId: 'cookie-only', emailVerified: true })
    const response = await requestJson('POST', '/api/auth/onboarding/complete', {
      ticket, verifier: 'ab'.repeat(32), username: 'unbound', password: 'password123', confirmPassword: 'password123',
    })
    expect(response.status).toBe(400)
    expect(response.json.code).toBe('oauth_onboarding_invalid')
    expect(await getOnboardingTicket(ticket)).not.toBeNull()
  })

  it('distinguishes missing registration credentials from the fifteen-minute ticket expiry', async () => {
    const body = { username: 'expired', password: 'password123', confirmPassword: 'password123' }
    const missing = await requestJson('POST', '/api/auth/onboarding/complete', body)
    expect(missing.status).toBe(400)
    expect(missing.json.code).toBe('oauth_onboarding_missing')
    const ticket = await createOnboardingTicket({ provider: 'google', providerUserId: 'expired', emailVerified: true })
    await getDb().prepare('UPDATE oauth_onboarding_tickets SET created_at = ?, expires_at = ?').run(Date.now() - 15 * 60_000, Date.now())
    const expired = await requestJson('POST', '/api/auth/onboarding/complete', body, { Cookie: `${authCookieNames().onboarding}=${ticket}` })
    expect(expired.status).toBe(400)
    expect(expired.json.code).toBe('oauth_onboarding_expired')
    expect(await findIdentity('google', 'expired')).toBeNull()
  })

  it('preserves the browser-bound ticket after validation errors and consumes it once under concurrent submissions', async () => {
    const verifier = '12'.repeat(32)
    const challenge = createHash('sha256').update(verifier).digest('hex')
    const ticket = await createOnboardingTicket({ provider: 'google', providerUserId: 'bound-race', emailVerified: true }, undefined, undefined, challenge)
    const body = { ticket, verifier, username: 'bounduser', password: 'password123', confirmPassword: 'different123' }
    const mismatch = await requestJson('POST', '/api/auth/onboarding/complete', body)
    expect(mismatch.json.code).toBe('password_mismatch')
    expect(await getOnboardingTicket(ticket)).not.toBeNull()
    const responses = await Promise.all(['firstbound', 'secondbound'].map(username => requestJson('POST', '/api/auth/onboarding/complete', { ...body, username, confirmPassword: body.password })))
    expect(responses.map(response => response.status).sort()).toEqual([200, 400])
    expect(responses.find(response => response.status === 400)?.json.code).toBe('oauth_onboarding_expired')
    expect(await getDb().prepare('SELECT COUNT(*) AS n FROM auth_identities').get()).toEqual({ n: 1 })
  })

  it('consumes one onboarding ticket and creates one identity under concurrent submissions', async () => {
    const ticket = await createOnboardingTicket({ provider: 'github', providerUserId: 'gh-race', emailVerified: true })
    const responses = await Promise.all(['firstuser', 'seconduser'].map(username => requestJson(
      'POST', '/api/auth/onboarding/complete',
      { username, password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )))
    expect(responses.filter(response => response.status === 200)).toHaveLength(1)
    expect(responses.find(response => response.status !== 200)?.json).toMatchObject({ code: 'oauth_onboarding_expired' })
    expect(await getDb().prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 })
    expect(await getDb().prepare('SELECT COUNT(*) AS n FROM auth_identities').get()).toEqual({ n: 1 })
  })

  it('rejects onboarding when passwords do not match', async () => {
    const ticket = (await createOnboardingTicket({ provider: 'google', providerUserId: 'g-new', emailVerified: false }))
    const res = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'badpw', password: 'password123', confirmPassword: 'different123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )
    expect(res.status).toBe(400)
    expect(res.json).toMatchObject({ ok: false, code: 'password_mismatch' })
  })

  it('preserves onboarding ticket after password mismatch and allows retry', async () => {
    const ticket = (await createOnboardingTicket({ provider: 'google', providerUserId: 'g-retry', emailVerified: false }))
    const mismatch = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'retryuser', password: 'password123', confirmPassword: 'different123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )
    expect(mismatch.status).toBe(400)
    expect(mismatch.json).toMatchObject({ ok: false, code: 'password_mismatch' })

    const retry = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'retryuser', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )
    expect(retry.status).toBe(200)
    expect((retry.json.user as { username: string }).username).toBe('retryuser')
    expect((await findIdentity('google', 'g-retry'))?.userId).toBe((retry.json.user as { id: string }).id)
  })

  it('preserves onboarding ticket after duplicate username and allows retry', async () => {
    await createLocalUserForTests('takenname', 'password123', 'Taken Name')
    const ticket = (await createOnboardingTicket({ provider: 'github', providerUserId: 'gh-retry', emailVerified: true }))
    const duplicate = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'takenname', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )
    expect(duplicate.status).toBe(400)
    expect(duplicate.json).toMatchObject({ ok: false, code: 'username_taken' })

    const retry = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'uniquename', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )
    expect(retry.status).toBe(200)
    expect((retry.json.user as { username: string }).username).toBe('uniquename')
    expect((await findIdentity('github', 'gh-retry'))?.userId).toBe((retry.json.user as { id: string }).id)
  })

  it('prevents reusing a deleted admin username during onboarding', async () => {
    process.env.ADMIN_USERS = 'deleted_admin'
    process.env.ACCOUNT_REGISTRATION_POLICY = 'open'
    const admin = await createLocalUserForTests('deleted_admin', 'password123', 'Deleted Admin')
    expect((await deleteAccount(admin.id))).toEqual({ ok: true })
    const ticket = (await createOnboardingTicket({ provider: 'github', providerUserId: 'gh-deleted-admin', emailVerified: true }))

    const res = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'deleted_admin', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )

    expect(res.status).toBe(400)
    expect(res.json).toMatchObject({ ok: false, code: 'username_taken' })
    expect((await findIdentity('github', 'gh-deleted-admin'))).toBeNull()
  })

  it('reports the current registration policy', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'

    const res = await requestJson('GET', '/api/auth/registration-policy')

    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ ok: true, policy: 'invite_only' })
  })

  it('requires an invite code for invite-only onboarding', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const ticket = (await createOnboardingTicket({ provider: 'github', providerUserId: 'gh-no-invite', emailVerified: true }))

    const res = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'noinvite', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )

    expect(res.status).toBe(400)
    expect(res.json).toMatchObject({ ok: false, code: 'invalid_invite' })
    expect((await findIdentity('github', 'gh-no-invite'))).toBeNull()
  })

  it('rejects invite-only oauth register start without an invite code', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'

    const res = await requestJson('POST', '/api/auth/oauth/github/start?intent=register')

    expect(res.status).toBe(403)
    expect(res.json).toMatchObject({ ok: false, code: 'invalid_invite' })
    expect(res.headers['Set-Cookie']).toBeUndefined()
  })

  it('rejects invite-only oauth register start with an invalid invite code', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'

    const res = await requestJson(
      'POST',
      '/api/auth/oauth/google/start?intent=register&inviteCode=oa_missing',
    )

    expect(res.status).toBe(403)
    expect(res.json).toMatchObject({ ok: false, code: 'invalid_invite' })
    expect(res.headers['Set-Cookie']).toBeUndefined()
  })

  it('rejects oauth register start when registration is disabled', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'disabled'

    const res = await requestJson('POST', '/api/auth/oauth/github/start?intent=register&inviteCode=oa_any')

    expect(res.status).toBe(403)
    expect(res.json).toMatchObject({ ok: false, code: 'registration_disabled' })
    expect(res.headers['Set-Cookie']).toBeUndefined()
  })

  it('rejects inviteCode body during invite-only onboarding without a pre-authorized invite', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const admin = await createLocalUserForTests('admin_inviter', 'password123', 'Admin Inviter')
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))
    const ticket = (await createOnboardingTicket({ provider: 'github', providerUserId: 'gh-invited', emailVerified: true }))

    const res = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'invited', password: 'password123', confirmPassword: 'password123', inviteCode: invite.code },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )

    expect(res.status).toBe(400)
    expect(res.json).toMatchObject({ ok: false, code: 'invalid_invite' })
    expect((await findIdentity('github', 'gh-invited'))).toBeNull()
    const row = (await getDb().prepare('SELECT used_by, used_at FROM account_invites WHERE id = ?').get(invite.id)) as {
      used_by: string | null
      used_at: number | null
    }
    expect(row.used_by).toBeNull()
    expect(row.used_at).toBeNull()
  })

  it('keeps onboarding retryable after inviteCode body is rejected without pre-authorization', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const admin = await createLocalUserForTests('reuse_admin', 'password123', 'Reuse Admin')
    const ticket = (await createOnboardingTicket({ provider: 'github', providerUserId: 'gh-second', emailVerified: true }))
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))

    const first = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'secondinvite', password: 'password123', confirmPassword: 'password123', inviteCode: invite.code },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )
    expect(first.status).toBe(400)
    expect(first.json).toMatchObject({ ok: false, code: 'invalid_invite' })

    const retry = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'secondinvite', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )

    expect(retry.status).toBe(400)
    expect(retry.json).toMatchObject({ ok: false, code: 'invalid_invite' })
    expect((await findIdentity('github', 'gh-second'))).toBeNull()
  })

  it('consumes the pre-authorized invite from onboarding ticket', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const admin = await createLocalUserForTests('preauth_admin', 'password123', 'Preauth Admin')
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce({
      provider: 'github',
      providerUserId: 'gh-preauth',
      providerLogin: 'preauth-gh',
      emailVerified: true,
    })

    const start = await requestJson(
      'POST',
      `/api/auth/oauth/github/start?intent=register&inviteCode=${encodeURIComponent(invite.code)}`,
    )
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state') ?? ''
    const callback = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${encodeURIComponent(state)}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )
    const onboardingCookie = cookiePairFromSetCookie(callback.headers['Set-Cookie'], authCookieNames().onboarding)

    const complete = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'preauthuser', password: 'password123', confirmPassword: 'password123' },
      { Cookie: onboardingCookie },
    )

    expect(complete.status).toBe(200)
    const userId = (complete.json.user as { id: string }).id
    const row = (await getDb().prepare('SELECT used_by, used_at FROM account_invites WHERE id = ?').get(invite.id)) as {
      used_by: string
      used_at: number
    }
    expect(row.used_by).toBe(userId)
    expect(row.used_at).toBeGreaterThan(0)
  })

  it('allows OAuth onboarding exactly up to a reusable invite limit', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const admin = await createLocalUserForTests('oauth_multi_admin', 'password123', 'Admin')
    const invite = (await createInvite(admin.id, {
      code: 'OAUTH-TWO', expiresAt: Date.now() + 86_400_000, maxUses: 2,
    }))

    for (const suffix of ['one', 'two']) {
      const start = await requestJson(
        'POST',
        `/api/auth/oauth/github/start?intent=register&inviteCode=${encodeURIComponent(invite.code)}`,
      )
      expect(start.status).toBe(200)
      vi.mocked(exchangeOAuthCode).mockResolvedValueOnce({
        provider: 'github',
        providerUserId: `gh-multi-${suffix}`,
        providerLogin: `multi-${suffix}`,
        emailVerified: true,
      })
      const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state') ?? ''
      const callback = await requestJson(
        'GET',
        `/api/auth/oauth/github/callback?code=ok&state=${encodeURIComponent(state)}`,
        undefined,
        { Cookie: startOAuthCookie(start) },
      )
      const onboardingCookie = cookiePairFromSetCookie(callback.headers['Set-Cookie'], authCookieNames().onboarding)
      const complete = await requestJson(
        'POST',
        '/api/auth/onboarding/complete',
        { username: `oauth${suffix}`, password: 'password123', confirmPassword: 'password123' },
        { Cookie: onboardingCookie },
      )
      expect(complete.status).toBe(200)
    }

    const rejected = await requestJson(
      'POST',
      `/api/auth/oauth/github/start?intent=register&inviteCode=${encodeURIComponent(invite.code)}`,
    )
    expect(rejected.status).toBe(403)
    expect(rejected.json).toMatchObject({ code: 'invalid_invite' })
    expect((await getDb().prepare('SELECT use_count FROM account_invites WHERE id = ?').get(invite.id)))
      .toEqual({ use_count: 2 })
  })

  it('requires admin access to create invites', async () => {
    process.env.ADMIN_USERS = 'admin'
    const nonAdmin = await createLocalUserForTests('regular_user', 'password123', 'Regular User')
    const token = (await createSession(nonAdmin.id))

    const unauthenticated = await requestJson('POST', '/api/admin/invites', { expiresInDays: 7 })
    expect(unauthenticated.status).toBe(401)
    expect(unauthenticated.json).toMatchObject({ ok: false, code: 'not_authenticated' })

    const forbidden = await requestJson(
      'POST',
      '/api/admin/invites',
      { expiresInDays: 7 },
      { Cookie: `${authCookieNames().session}=${token}` },
    )
    expect(forbidden.status).toBe(403)
    expect(forbidden.json).toMatchObject({ ok: false, code: 'admin_required' })
  })

  it('lets admins create and list invites without exposing plaintext codes in the list', async () => {
    process.env.ADMIN_USERS = 'admin'
    const admin = await createLocalUserForTests('admin', 'password123', 'Admin')
    const token = (await createSession(admin.id))

    const created = await requestJson(
      'POST',
      '/api/admin/invites',
      { expiresInDays: 7 },
      { Cookie: `${authCookieNames().session}=${token}` },
    )

    expect(created.status).toBe(200)
    expect(created.json).toMatchObject({ ok: true })
    const code = ((created.json.invite as Record<string, unknown>).code as string)
    expect(code).toMatch(/^oa_/)

    const listed = await requestJson('GET', '/api/admin/invites', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    expect(listed.status).toBe(200)
    expect(JSON.stringify(listed.json)).not.toContain(code)
    expect((listed.json.invites as Array<{ status: string }>)[0].status).toBe('active')
  })

  it('lets admins create a custom reusable expiring invite', async () => {
    process.env.ADMIN_USERS = 'admin'
    const admin = await createLocalUserForTests('admin', 'password123', 'Admin')
    const token = (await createSession(admin.id))
    const expiresAt = Date.now() + 2 * 24 * 60 * 60 * 1000

    const created = await requestJson('POST', '/api/admin/invites', {
      code: 'FAMILY-2026', expiresAt, maxUses: 4,
    }, { Cookie: `${authCookieNames().session}=${token}` })

    expect(created.status).toBe(200)
    expect(created.json).toMatchObject({
      ok: true,
      invite: { code: 'FAMILY-2026', expiresAt, maxUses: 4, useCount: 0 },
    })
    const listed = await requestJson('GET', '/api/admin/invites', undefined, {
      Cookie: `${authCookieNames().session}=${token}`,
    })
    expect(listed.json).toMatchObject({
      ok: true,
      invites: [expect.objectContaining({ expiresAt, maxUses: 4, useCount: 0, status: 'active' })],
    })
    expect(JSON.stringify(listed.json)).not.toContain('FAMILY-2026')
  })

  it('rejects a duplicate custom invite code', async () => {
    process.env.ADMIN_USERS = 'admin'
    const admin = await createLocalUserForTests('admin', 'password123', 'Admin')
    const token = (await createSession(admin.id))
    const headers = { Cookie: `${authCookieNames().session}=${token}` }
    const body = { code: '  DUPLICATE  ', expiresInDays: 7, maxUses: 2 }
    expect((await requestJson('POST', '/api/admin/invites', body, headers)).status).toBe(200)

    const duplicate = await requestJson('POST', '/api/admin/invites', {
      ...body, code: 'DUPLICATE',
    }, headers)
    expect(duplicate.status).toBe(400)
    expect(duplicate.json).toMatchObject({ ok: false, code: 'invite_code_taken' })
  })

  it.each([
    [{ code: 'x'.repeat(129), expiresInDays: 7, maxUses: 1 }, 'invalid_invite_code'],
    [{ expiresAt: Date.now() - 1, maxUses: 1 }, 'invalid_invite_expiry'],
    [{ expiresAt: Date.now() + 1000, expiresInDays: 7, maxUses: 1 }, 'invalid_invite_expiry'],
    [{ expiresInDays: 366, maxUses: 1 }, 'invalid_invite_expiry'],
    [{ expiresInDays: 7, maxUses: 0 }, 'invalid_invite_max_uses'],
    [{ expiresInDays: 7, maxUses: 1.5 }, 'invalid_invite_max_uses'],
  ])('rejects invalid invite creation input %#', async (body, code) => {
    process.env.ADMIN_USERS = 'admin'
    const admin = await createLocalUserForTests('admin', 'password123', 'Admin')
    const token = (await createSession(admin.id))
    const response = await requestJson('POST', '/api/admin/invites', body, {
      Cookie: `${authCookieNames().session}=${token}`,
    })
    expect(response.status).toBe(400)
    expect(response.json).toMatchObject({ ok: false, code })
  })

  it('lets admins revoke unused invites', async () => {
    process.env.ADMIN_USERS = 'admin'
    const admin = await createLocalUserForTests('admin', 'password123', 'Admin')
    const token = (await createSession(admin.id))
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))

    const revoked = await requestJson(
      'POST',
      `/api/admin/invites/${invite.id}/revoke`,
      {},
      { Cookie: `${authCookieNames().session}=${token}` },
    )

    expect(revoked.status).toBe(200)
    expect(revoked.json).toMatchObject({ ok: true })
    const listed = await requestJson('GET', '/api/admin/invites', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    const row = (listed.json.invites as Array<{ id: string; status: string }>).find(inviteRow => inviteRow.id === invite.id)
    expect(row?.status).toBe('revoked')
  })

  it('blocks new onboarding when registration is disabled', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'disabled'
    const ticket = (await createOnboardingTicket({ provider: 'google', providerUserId: 'g-disabled', emailVerified: true }))

    const res = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      { username: 'disableduser', password: 'password123', confirmPassword: 'password123' },
      { Cookie: `${authCookieNames().onboarding}=${ticket}` },
    )

    expect(res.status).toBe(400)
    expect(res.json).toMatchObject({ ok: false, code: 'registration_disabled' })
    expect((await findIdentity('google', 'g-disabled'))).toBeNull()
  })

  it('starts OAuth through a first-party form navigation and completes the cookie-bound login', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'https://formal.example')
    vi.stubEnv('PUBLIC_API_BASE', 'https://api.other.example')
    const user = await createLocalUserForTests('oauth_form', 'password123', 'OAuth form')
    const profile = { provider: 'github' as const, providerUserId: 'github-form-user', emailVerified: true }
    await linkIdentity(user.id, profile)
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)
    const start = await requestJson('POST', '/api/auth/oauth/github/start', new URLSearchParams({
      protocol: '2', intent: 'login', returnTo: '/?page=workshop',
    }), { Origin: 'https://formal.example', 'Content-Type': 'application/x-www-form-urlencoded',
      'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' })
    expect(start.status).toBe(302)
    expect(start.headers['Cache-Control']).toBe('no-store')
    const authorization = new URL(String(start.headers.Location))
    expect(authorization.origin).toBe('https://oauth.example')
    const state = authorization.searchParams.get('state')
    expect(state).toBeTruthy()
    expect(start.headers['Set-Cookie']).toContain('__Host-oa-oauth-state=')
    expect(start.headers['Set-Cookie']).toContain('Secure')
    expect(start.headers['Set-Cookie']).toContain('SameSite=None')
    expect(start.headers['Set-Cookie']).not.toContain('Partitioned')
    const callback = await requestJson('GET', `/api/auth/oauth/github/callback?state=${state}&code=ok`, undefined,
      { Cookie: startOAuthCookie(start) })
    expect(callback.status).toBe(302)
    expect(callback.headers.Location).toBe('https://formal.example/?page=workshop')
    const cookie = cookiePairFromSetCookie(callback.headers['Set-Cookie'], authCookieNames().session)
    expect(await validateSession(decodeURIComponent(cookie.split('=')[1]!))).toMatchObject({ id: user.id })
  })

  it('keeps the current form protocol mandatory for metadata-free HTTP development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('RELEASE_CHANNEL', 'stable')
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'http://192.168.1.20:5173')
    vi.stubEnv('PUBLIC_API_BASE', 'http://192.168.1.20:5175')
    const headers = { Origin: 'http://192.168.1.20:5173', 'Content-Type': 'application/x-www-form-urlencoded' }
    const obsolete = await requestJson('POST', '/api/auth/oauth/github/start', new URLSearchParams({ protocol: '1', intent: 'login' }), headers)
    expect(obsolete.status).toBe(426)
    expect(await getDb().prepare('SELECT state_hash FROM oauth_states').all()).toEqual([])
    const current = await requestJson('POST', '/api/auth/oauth/github/start', new URLSearchParams({ protocol: '2', intent: 'login' }), headers)
    expect(current.status).toBe(302)
    expect(current.headers['Set-Cookie']).toContain('oa_dev_oauth_state=')
    expect(current.headers['Set-Cookie']).not.toContain('Secure')
  })

  it('rejects invalid OAuth form revisions and fields before creating any state', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'https://formal.example')
    vi.stubEnv('PUBLIC_API_BASE', 'https://api.other.example')
    const headers = { Origin: 'https://formal.example', 'Content-Type': 'application/x-www-form-urlencoded',
      'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' }
    for (const [body, status] of [
      ['intent=login', 426], ['protocol=1&intent=login', 426], ['protocol=2&protocol=2&intent=login', 426],
      ['protocol=2&intent=link', 400], ['protocol=2&intent=login&intent=register', 400],
      ['protocol=2&intent=login&userId=another', 400], ['protocol=2&intent=login&returnTo=' + 'x'.repeat(4096), 413],
    ] satisfies Array<[string, number]>) {
      const response = await requestJson('POST', '/api/auth/oauth/github/start?protocol=2&intent=login', new URLSearchParams(body), headers)
      expect(response.status).toBe(status)
      expect(response.headers['Set-Cookie']).toBeUndefined()
      expect(await getDb().prepare('SELECT state_hash FROM oauth_states').all()).toEqual([])
    }
    const denied = await requestJson('POST', '/api/auth/oauth/github/start', new URLSearchParams({ protocol: '2', intent: 'login' }),
      { ...headers, Origin: 'https://pre.formal.example' })
    expect(denied.status).toBe(403)
    expect(await getDb().prepare('SELECT state_hash FROM oauth_states').all()).toEqual([])
  })

  it('preserves form registration invitation, return location and onboarding proof through the callback', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'https://formal.example')
    vi.stubEnv('PUBLIC_API_BASE', 'https://api.other.example')
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const admin = await createLocalUserForTests('form_invite_admin', 'password123')
    const invite = await createInvite(admin.id, { expiresAt: Date.now() + 86_400_000, maxUses: 1 })
    const challenge = createHash('sha256').update('onboarding-form-verifier').digest('hex')
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce({ provider: 'google', providerUserId: 'google-form-register', emailVerified: true })
    const start = await requestJson('POST', '/api/auth/oauth/google/start?intent=link&returnTo=%2Fwrong', new URLSearchParams({
      protocol: '2', intent: 'register', inviteCode: invite.code, onboardingChallenge: challenge, returnTo: '/?page=workshop',
    }), { Origin: 'https://formal.example', 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' })
    expect(start.status).toBe(302)
    const state = new URL(String(start.headers.Location)).searchParams.get('state')
    const callback = await requestJson('GET', `/api/auth/oauth/google/callback?state=${state}&code=ok`, undefined,
      { Cookie: startOAuthCookie(start) })
    expect(callback.status).toBe(302)
    const location = new URL(String(callback.headers.Location))
    expect(location.origin).toBe('https://formal.example')
    expect(location.search).toBe('?page=onboarding')
    const ticket = new URLSearchParams(location.hash.slice(1)).get('onboardingTicket')
    expect(ticket).toBeTruthy()
    expect(await getOnboardingTicket(ticket!)).toMatchObject({
      provider: 'google', providerUserId: 'google-form-register', inviteCodeHash: hashInviteCode(invite.code),
      onboardingChallenge: challenge, returnTo: '/?page=workshop',
    })
    expect(callback.headers['Set-Cookie']).not.toContain(`${authCookieNames().session}=`)
  })

  it('redirects OAuth form registration failures back to the formal login without creating state', async () => {
    vi.stubEnv('PUBLIC_APP_ORIGIN', 'https://formal.example')
    vi.stubEnv('PUBLIC_API_BASE', 'https://api.other.example')
    const headers = { Origin: 'https://formal.example', 'Content-Type': 'application/x-www-form-urlencoded',
      'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' }
    for (const [policy, code] of [['disabled', 'registration_disabled'], ['invite_only', 'invalid_invite']]) {
      process.env.ACCOUNT_REGISTRATION_POLICY = policy
      const response = await requestJson('POST', '/api/auth/oauth/google/start', new URLSearchParams({ protocol: '2', intent: 'register' }), headers)
      expect(response.status).toBe(302)
      expect(response.headers.Location).toBe(`https://formal.example/?page=login&authError=${code}`)
      expect(response.headers['Set-Cookie']).toBeUndefined()
      expect(await getDb().prepare('SELECT state_hash FROM oauth_states').all()).toEqual([])
    }
  })

  it('allows existing OAuth users to log in when registration is disabled', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'disabled'
    const existing = await createLocalUserForTests('existing_oauth', 'password123', 'Existing OAuth')
    ;(await linkIdentity(existing.id, {
      provider: 'github',
      providerUserId: 'gh-existing-disabled',
      providerLogin: 'existing-gh',
      emailVerified: true,
    }))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce({
      provider: 'github',
      providerUserId: 'gh-existing-disabled',
      providerLogin: 'existing-gh',
      emailVerified: true,
    })
    const start = await requestJson('POST', '/api/auth/oauth/github/start?intent=login')
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state') ?? ''

    const callback = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${encodeURIComponent(state)}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )

    expect(callback.status).toBe(302)
    expect(callback.headers['Set-Cookie']).toContain(`${authCookieNames().session}=`)
    expect(callback.headers['Set-Cookie']).not.toContain('Partitioned')
  })

  it('rejects inviteCode body after intent=login onboarding for an unlinked identity', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const admin = await createLocalUserForTests('login_invite_admin', 'password123', 'Login Invite Admin')
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce({
      provider: 'github',
      providerUserId: 'gh-login-unlinked',
      providerLogin: 'login-unlinked-gh',
      emailVerified: true,
    })

    const start = await requestJson('POST', '/api/auth/oauth/github/start?intent=login')
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state') ?? ''
    const callback = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${encodeURIComponent(state)}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )
    const onboardingCookie = cookiePairFromSetCookie(callback.headers['Set-Cookie'], authCookieNames().onboarding)

    const complete = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      {
        username: 'logininviteuser',
        password: 'password123',
        confirmPassword: 'password123',
        inviteCode: invite.code,
      },
      { Cookie: onboardingCookie },
    )

    expect(complete.status).toBe(400)
    expect(complete.json).toMatchObject({ ok: false, code: 'invalid_invite' })
    expect((await findIdentity('github', 'gh-login-unlinked'))).toBeNull()
    const row = (await getDb().prepare('SELECT used_by, used_at FROM account_invites WHERE id = ?').get(invite.id)) as {
      used_by: string | null
      used_at: number | null
    }
    expect(row.used_by).toBeNull()
    expect(row.used_at).toBeNull()
  })

  it('test oauth helper is unavailable by default', async () => {
    delete process.env.ENABLE_AUTH_TEST_HELPERS
    const res = await requestJson('POST', '/api/test/oauth/github/callback', { providerUserId: 'x' })
    expect(res.status).toBe(404)
  })

  it('test oauth helper creates onboarding cookie when explicitly enabled outside production', async () => {
    process.env.NODE_ENV = 'test'
    process.env.ENABLE_AUTH_TEST_HELPERS = '1'
    const res = await requestJson('POST', '/api/test/oauth/github/callback', {
      providerUserId: 'gh-e2e',
      providerLogin: 'gh-e2e',
      email: 'gh-e2e@example.com',
      displayName: 'GH E2E',
    })
    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ ok: true, provider: 'github', mode: 'onboarding' })
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().onboarding}=`)
  })

  it('test oauth helper logs in an existing linked user when identity already exists', async () => {
    process.env.NODE_ENV = 'test'
    process.env.ENABLE_AUTH_TEST_HELPERS = '1'
    const user = await createLocalUserForTests('oauthlogin', 'password123', 'OAuth Login')
    ;(await linkIdentity(user.id, {
      provider: 'google',
      providerUserId: 'google-existing',
      providerLogin: 'google-existing',
      email: 'existing@example.com',
      emailVerified: true,
      displayName: 'Existing Google',
    }))

    const res = await requestJson('POST', '/api/test/oauth/google/callback', {
      providerUserId: 'google-existing',
      providerLogin: 'google-existing',
      email: 'existing@example.com',
      displayName: 'Existing Google',
    })

    expect(res.status).toBe(200)
    expect(res.json).toMatchObject({ ok: true, provider: 'google', mode: 'login' })
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=`)
    expect((await validateSession(cookiePairFromSetCookie(res.headers['Set-Cookie'], authCookieNames().session).split('=')[1] ?? ''))).toMatchObject({
      username: 'oauthlogin',
    })
  })

  it('test oauth helper remains unavailable in production', async () => {
    process.env.PUBLIC_API_BASE = 'https://api.example.test'
    process.env.PUBLIC_APP_ORIGIN = 'https://app.example.test'
    process.env.NODE_ENV = 'production'
    process.env.ENABLE_AUTH_TEST_HELPERS = '1'
    const res = await requestJson('POST', '/api/test/oauth/github/callback', { providerUserId: 'x' })
    expect(res.status).toBe(404)
  })

  describe.each(['github', 'google'] as const)('%s account linking', (provider) => {
    async function startLink(userId: string) {
      const token = await createSession(userId)
      const headers = { Cookie: `${authCookieNames().session}=${token}`, Origin: 'https://app.example' }
      process.env.PUBLIC_APP_ORIGIN = 'https://app.example/open-agricola/'
      const start = await requestJson('POST', `/api/auth/oauth/${provider}/start?intent=link`, {}, headers)
      expect(start.status).toBe(200)
      expect(start.json.ok).toBe(true)
      expect(start.headers['Set-Cookie']).toBeUndefined()
      const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state')!
      return { state, headers }
    }

    it('returns a cookie-free callback handoff and completes under the original session', async () => {
      const user = await createLocalUserForTests(`link_${provider}`, 'password123', 'Link User')
      const { state, headers } = await startLink(user.id)
      const profile = { provider, providerUserId: `${provider}-link`, emailVerified: true }
      vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)
      const callback = await requestJson('GET', `/api/auth/oauth/${provider}/callback?state=${state}&code=secret-code`)
      expect(callback.status).toBe(302)
      const location = new URL(String(callback.headers.Location))
      expect(location.pathname).toBe('/open-agricola/')
      expect(location.search).toBe('?page=settings')
      expect(location.search).not.toContain('secret-code')
      expect(new URLSearchParams(location.hash.slice(1))).toEqual(new URLSearchParams({
        accountLinkProvider: provider, accountLinkState: state, accountLinkCode: 'secret-code',
      }))
      expect(await findIdentity(provider, profile.providerUserId)).toBeNull()
      const complete = await requestJson('POST', `/api/auth/oauth/${provider}/complete`, {
        state, code: 'secret-code',
      }, headers)
      expect(complete.status).toBe(200)
      expect(complete.json).toMatchObject({ ok: true })
      expect(await getDb().prepare('SELECT account_pkce_verifier FROM oauth_states WHERE used_at IS NOT NULL').get()).toEqual({ account_pkce_verifier: null })
      expect(await findIdentity(provider, profile.providerUserId)).toEqual({ userId: user.id })
      expect(exchangeOAuthCode).toHaveBeenCalledWith(provider, 'secret-code', expect.anything(), expect.anything(), expect.stringMatching(/^[\w-]{43}$/))
      const replay = await requestJson('POST', `/api/auth/oauth/${provider}/complete`, { state, code: 'secret-code' }, headers)
      expect(replay.status).toBe(400)
      expect(replay.json.code).toBe('oauth_state_invalid')
    })

    it('rejects unauthenticated, foreign-user and wrong-provider completion without consuming owner state', async () => {
      const user = await createLocalUserForTests(`owner_${provider}`, 'password123', 'Owner')
      const other = await createLocalUserForTests(`other_${provider}`, 'password123', 'Other')
      const { state, headers } = await startLink(user.id)
      const body = { state, code: 'code' }
      const anonymous = await requestJson('POST', `/api/auth/oauth/${provider}/complete`, body)
      expect(anonymous.status).toBe(401)
      const foreign = await requestJson('POST', `/api/auth/oauth/${provider}/complete`, body, {
        ...headers, Cookie: `${authCookieNames().session}=${await createSession(other.id)}`,
      })
      expect(foreign.status).toBe(400)
      const wrong = provider === 'github' ? 'google' : 'github'
      expect((await requestJson('POST', `/api/auth/oauth/${wrong}/complete`, body, headers)).status).toBe(400)
      const profile = { provider, providerUserId: `${provider}-owner`, emailVerified: true }
      vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)
      expect((await requestJson('POST', `/api/auth/oauth/${provider}/complete`, body, headers)).status).toBe(200)
      expect(await findIdentity(provider, profile.providerUserId)).toEqual({ userId: user.id })
    })

    it('returns cancellation to settings and leaves identities unchanged', async () => {
      const user = await createLocalUserForTests(`cancel_${provider}`, 'password123', 'Cancel')
      const { state, headers } = await startLink(user.id)
      const callback = await requestJson('GET', `/api/auth/oauth/${provider}/callback?state=${state}&error=access_denied`)
      const location = new URL(String(callback.headers.Location))
      expect(location.search).toBe('?page=settings')
      expect(new URLSearchParams(location.hash.slice(1)).get('accountLinkError')).toBe('oauth_cancelled')
      const complete = await requestJson('POST', `/api/auth/oauth/${provider}/complete`, { state, error: 'oauth_cancelled' }, headers)
      expect(complete.status).toBe(400)
      expect(complete.json.code).toBe('oauth_cancelled')
      expect((await requestJson('GET', '/api/auth/identities', undefined, headers)).json.identities).toEqual([])
    })

    it('rejects expired and non-link states and reports provider failures', async () => {
      const user = await createLocalUserForTests(`expired_${provider}`, 'password123', 'Expired')
      const { state, headers } = await startLink(user.id)
      await getDb().exec('UPDATE oauth_states SET expires_at = 0')
      const expired = await requestJson('POST', `/api/auth/oauth/${provider}/complete`, { state, code: 'code' }, headers)
      expect(expired.json.code).toBe('oauth_state_invalid')
      const loginState = await createOAuthState({ provider, intent: 'login', userId: user.id })
      expect((await requestJson('POST', `/api/auth/oauth/${provider}/complete`, { state: loginState, code: 'code' }, headers)).json.code).toBe('oauth_state_invalid')
      const retry = await startLink(user.id)
      vi.mocked(exchangeOAuthCode).mockRejectedValueOnce(new Error('provider unavailable'))
      expect((await requestJson('POST', `/api/auth/oauth/${provider}/complete`, { state: retry.state, code: 'code' }, headers)).json.code).toBe('oauth_profile_failed')
    })

    it('preserves identity uniqueness and never creates a new login session on linking', async () => {
      const owner = await createLocalUserForTests(`taken_${provider}`, 'password123', 'Taken')
      const user = await createLocalUserForTests(`current_${provider}`, 'password123', 'Current')
      const profile = { provider, providerUserId: `${provider}-taken`, emailVerified: true }
      await linkIdentity(owner.id, profile)
      const { state, headers } = await startLink(user.id)
      vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)
      const complete = await requestJson('POST', `/api/auth/oauth/${provider}/complete`, { state, code: 'code' }, headers)
      expect(complete.status).toBe(409)
      expect(complete.json.code).toBe('oauth_identity_taken')
      expect(complete.headers['Set-Cookie']).toBeUndefined()
      expect(await findIdentity(provider, profile.providerUserId)).toEqual({ userId: owner.id })
      expect(await getDb().prepare('SELECT COUNT(*) AS count FROM sessions').get()).toMatchObject({ count: 1 })
    })

    it('requires an authenticated trusted POST to start linking', async () => {
      expect((await requestJson('POST', `/api/auth/oauth/${provider}/start?intent=link`, {})).status).toBe(401)
      const user = await createLocalUserForTests(`csrf_${provider}`, 'password123', 'CSRF')
      const token = await createSession(user.id)
      expect((await requestJson('POST', `/api/auth/oauth/${provider}/start?intent=link`, {}, {
        Cookie: `${authCookieNames().session}=${token}`, Origin: 'https://untrusted.example',
      })).status).toBe(403)
    })
  })

  it('rejects link states without PKCE even when callback cookies are present', async () => {
    const user = await createLocalUserForTests('unsafe_link', 'password123', 'Unsafe Link')
    const state = await createOAuthState({ provider: 'github', intent: 'link', userId: user.id })
    const callback = await requestJson('GET', `/api/auth/oauth/github/callback?code=ok&state=${state}`, undefined, {
      Cookie: `${oauthCookieForState(state)}; oa_session=${await createSession(user.id)}`,
    })
    expect(callback.status).toBe(302)
    expect(callback.headers.Location).toContain('page=settings&authError=oauth_state_invalid')
    expect(await getDb().prepare('SELECT COUNT(*) AS count FROM auth_identities').get()).toMatchObject({ count: 0 })
  })

  it('binds OAuth callback state to the initiating browser cookie', async () => {
    const user = await createLocalUserForTests('statebound', 'password123', 'State Bound')
    const profile = {
      provider: 'github' as const,
      providerUserId: 'gh-statebound',
      providerLogin: 'statebound-gh',
      emailVerified: true,
    }
    ;(await linkIdentity(user.id, profile))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)

    const start = await requestJson('POST', '/api/auth/oauth/github/start')
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state') ?? ''

    const withoutCookie = await requestJson('GET', `/api/auth/oauth/github/callback?code=ok&state=${state}`)
    expect(withoutCookie.status).toBe(302)
    expect(withoutCookie.headers.Location).toContain('authError=oauth_state_invalid')
    expect(withoutCookie.headers['Set-Cookie']).toContain(`${authCookieNames().oauthState}=;`)
    expect(withoutCookie.headers['Set-Cookie']).not.toContain(`${authCookieNames().session}=`)

    const withCookie = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${state}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )
    expect(withCookie.status).toBe(302)
    expect(withCookie.headers['Set-Cookie']).toContain(`${authCookieNames().session}=`)
    expect(withCookie.headers['Set-Cookie']).toContain(`${authCookieNames().oauthState}=;`)
  })

  it('carries invite hash from oauth start into onboarding ticket', async () => {
    process.env.ACCOUNT_REGISTRATION_POLICY = 'invite_only'
    const admin = await createLocalUserForTests('hash_admin', 'password123', 'Hash Admin')
    const invite = (await createInvite(admin.id, { expiresAt: Date.now() + 7 * 86_400_000, maxUses: 1 }))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce({
      provider: 'github',
      providerUserId: 'gh-hashed-invite',
      providerLogin: 'hash-gh',
      emailVerified: true,
    })

    const start = await requestJson(
      'POST',
      `/api/auth/oauth/github/start?intent=register&inviteCode=${encodeURIComponent(invite.code)}`,
    )
    expect(start.status).toBe(200)

    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state') ?? ''
    const callback = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${encodeURIComponent(state)}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )
    expect(callback.status).toBe(302)

    const onboardingCookie = cookiePairFromSetCookie(callback.headers['Set-Cookie'], authCookieNames().onboarding)
    const ticket = decodeURIComponent(onboardingCookie.slice(authCookieNames().onboarding.length + 1))
    const profile = (await getOnboardingTicket(ticket))
    expect(profile?.inviteCodeHash).toBe(hashInviteCode(invite.code))
  })

  it('preserves safe returnTo through OAuth onboarding completion', async () => {
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'
    const profile = {
      provider: 'github' as const,
      providerUserId: 'gh-onboarding-return',
      providerLogin: 'onboarding-return-gh',
      emailVerified: true,
      displayName: 'Onboarding Return',
    }
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)

    const start = await requestJson('POST', '/api/auth/oauth/github/start?returnTo=%2Fopen-agricola%2F%3Fpage%3Dworkshop')
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state') ?? ''
    const callback = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${state}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )
    expect(callback.status).toBe(302)
    expect(callback.headers.Location).toBe('https://frontend.example/open-agricola/?page=onboarding')
    const onboardingCookie = cookiePairFromSetCookie(callback.headers['Set-Cookie'], authCookieNames().onboarding)

    const complete = await requestJson(
      'POST',
      '/api/auth/onboarding/complete',
      {
        username: 'returnuser',
        displayName: 'Return User',
        password: 'password123',
        confirmPassword: 'password123',
      },
      { Cookie: onboardingCookie },
    )

    expect(complete.status).toBe(200)
    expect(complete.json).toMatchObject({ ok: true, returnTo: '/?page=workshop' })
    expect(complete.headers['Set-Cookie']).toContain(`${authCookieNames().session}=`)
  })

  it('redirects OAuth app destinations to PUBLIC_APP_ORIGIN while preserving safe returnTo', async () => {
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'
    const user = await createLocalUserForTests('frontredir', 'password123', 'Front Redir')
    const profile = {
      provider: 'github' as const,
      providerUserId: 'gh-frontredir',
      providerLogin: 'frontredir-gh',
      emailVerified: true,
    }
    ;(await linkIdentity(user.id, profile))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)

    const start = await requestJson('POST', '/api/auth/oauth/github/start?returnTo=%2F%3Fpage%3Dsettings')
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state')
    const res = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${state}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )

    expect(res.status).toBe(302)
    expect(res.headers.Location).toBe('https://frontend.example/open-agricola/?page=settings')
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().session}=`)
    expect(res.headers['Set-Cookie']).toContain(`${authCookieNames().oauthState}=;`)
  })

  it('does not duplicate PUBLIC_APP_ORIGIN path base when OAuth returnTo already includes it', async () => {
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'
    const user = await createLocalUserForTests('baseredir', 'password123', 'Base Redir')
    const profile = {
      provider: 'github' as const,
      providerUserId: 'gh-baseredir',
      providerLogin: 'baseredir-gh',
      emailVerified: true,
    }
    ;(await linkIdentity(user.id, profile))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)

    const start = await requestJson('POST', '/api/auth/oauth/github/start?returnTo=%2Fopen-agricola%2F%3Fpage%3Dworkshop')
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state')
    const res = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${state}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )

    expect(res.status).toBe(302)
    expect(res.headers.Location).toBe('https://frontend.example/open-agricola/?page=workshop')
  })

  it('does not duplicate PUBLIC_APP_ORIGIN path base when OAuth returnTo omits the trailing slash before query', async () => {
    process.env.PUBLIC_APP_ORIGIN = 'https://frontend.example/open-agricola/'
    const user = await createLocalUserForTests('querybase', 'password123', 'Query Base')
    const profile = {
      provider: 'github' as const,
      providerUserId: 'gh-querybase',
      providerLogin: 'querybase-gh',
      emailVerified: true,
    }
    ;(await linkIdentity(user.id, profile))
    vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)

    const start = await requestJson('POST', '/api/auth/oauth/github/start?returnTo=%2Fopen-agricola%3Fpage%3Dworkshop')
    const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state')
    const res = await requestJson(
      'GET',
      `/api/auth/oauth/github/callback?code=ok&state=${state}`,
      undefined,
      { Cookie: startOAuthCookie(start) },
    )

    expect(res.status).toBe(302)
    expect(res.headers.Location).toBe('https://frontend.example/open-agricola/?page=workshop')
  })

  it('returns stable auth error codes from representative cookie auth routes', async () => {
    const missingLogin = await requestJson('POST', '/api/auth/login', {})
    expect(missingLogin.status).toBe(400)
    expect(missingLogin.json).toMatchObject({ ok: false, code: 'missing_fields' })

    const unauthMe = await requestJson('GET', '/api/auth/me')
    expect(unauthMe.status).toBe(401)
    expect(unauthMe.json).toMatchObject({ ok: false, code: 'not_authenticated' })

    const unauthProfile = await requestJson('PATCH', '/api/auth/profile', { displayName: 'Name' })
    expect(unauthProfile.status).toBe(401)
    expect(unauthProfile.json).toMatchObject({ ok: false, code: 'not_authenticated' })

    const user = await createLocalUserForTests('pwuser', 'password123', 'Pw User')
    const token = (await createSession(user.id))
    const missingPasswordFields = await requestJson(
      'POST',
      '/api/auth/change-password',
      {},
      { Cookie: `${authCookieNames().session}=${token}` },
    )
    expect(missingPasswordFields.status).toBe(400)
    expect(missingPasswordFields.json).toMatchObject({ ok: false, code: 'missing_fields' })
  })

  it('ignores external oauth returnTo redirects', async () => {
    const user = await createLocalUserForTests('oauthuser', 'password123', 'OAuth User')
    const profile = {
      provider: 'github' as const,
      providerUserId: 'gh-oauthuser',
      providerLogin: 'oauth-gh',
      emailVerified: true,
    }
    ;(await linkIdentity(user.id, profile))

    for (const returnTo of ['https://evil.test', '//evil.test', '\\\\evil']) {
      vi.mocked(exchangeOAuthCode).mockResolvedValueOnce(profile)
      const start = await requestJson('POST', `/api/auth/oauth/github/start?returnTo=${encodeURIComponent(returnTo)}`)
      const state = new URL(String(start.json.authorizationUrl)).searchParams.get('state')
      const res = await requestJson(
        'GET',
        `/api/auth/oauth/github/callback?code=ok&state=${state}`,
        undefined,
        { Cookie: startOAuthCookie(start) },
      )

      expect(res.status).toBe(302)
      expect(res.headers.Location).toBe('http://localhost/')
    }
  })

  it('allows PATCH and PUT in CORS preflight methods', async () => {
    const res = await requestJson('OPTIONS', '/api/auth/profile')
    expect(res.status).toBe(204)
    expect(res.headers['Access-Control-Allow-Methods']).toContain('PATCH')
    expect(res.headers['Access-Control-Allow-Methods']).toContain('PUT')
  })

  it('allows the client capability header through the real server entry preflight before game routing', async () => {
    const res = await requestJson('OPTIONS', '/api/game/state', undefined, {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'x-open-agricola-client-capabilities',
    })
    expect(res.status).toBe(204)
    expect(String(res.headers['Access-Control-Allow-Headers']).toLowerCase().split(',').map(header => header.trim())).toContain('x-open-agricola-client-capabilities')
    expect(res.json).toEqual({})
  })
  it('propagates current-session and all-session logout to the matching prerelease grants through the real HTTP routes', async () => {
    const pre = prereleaseAuthorityRequests()
    const user = await createLocalUserForTests('pre_logout_scope', 'password123', 'Pre Logout')
    await getDb().prepare('INSERT INTO beta_access(user_id,granted_at) VALUES(?,?)').run(user.id, Date.now())
    const one = await createSession(user.id), two = await createSession(user.id)
    expect((await requestJson('GET', '/api/auth/me', undefined, pre.targetHeaders)).status).toBe(401)
    const first = await pre.enter(one), sameSource = await pre.enter(one), otherSource = await pre.enter(two)
    expect((await requestJson('POST', '/api/auth/logout', {}, { Cookie: `${authCookieNames().session}=${one}` })).status).toBe(200)
    for (const grantId of [first, sameSource]) expect((await pre.status(grantId)).json).toMatchObject({ state: { source: { kind: 'invalid' } } })
    expect((await pre.status(otherSource)).json).toMatchObject({ state: { source: { kind: 'active' } } })
    expect((await requestJson('POST', '/api/auth/logout-all', {}, { Cookie: `${authCookieNames().session}=${two}` })).status).toBe(200)
    expect((await pre.status(otherSource)).json).toMatchObject({ state: { source: { kind: 'invalid' } } })
    const events = await pre.target('events')
    expect(events.status).toBe(200)
    expect(events.json.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'source_revoked', grantId: first }),
      expect.objectContaining({ kind: 'source_revoked', grantId: sameSource }),
      expect.objectContaining({ kind: 'source_revoked', grantId: otherSource }),
    ]))
  })

  it('keeps formal account deletion pending until the prerelease identity cleanup receipt arrives', async () => {
    const pre = prereleaseAuthorityRequests()
    const user = await createLocalUserForTests('pre_delete_receipt', 'password123', 'Pre Delete')
    await getDb().prepare('INSERT INTO beta_access(user_id,granted_at) VALUES(?,?)').run(user.id, Date.now())
    const token = await createSession(user.id)
    await pre.enter(token)
    const deletion = await requestJson('DELETE', '/api/auth/account', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    expect(deletion.status).toBe(202)
    expect(deletion.json).toMatchObject({ ok: true, pending: true })
    expect(await validateSession(token ?? '')).toBeNull()
    const listed = await pre.target('events')
    if (!Array.isArray(listed.json.events)) throw new Error('Expected pending identity events')
    const event = listed.json.events.find(value => value.kind === 'account_deleted')
    expect(event).toMatchObject({ userId: user.id, grantId: null })
    const acknowledged = await pre.target('acknowledgements', { eventId: event.id, outcome: 'deleted' })
    expect(acknowledged.status).toBe(200)
    expect(acknowledged.json).toMatchObject({ ok: true, receipt: { eventId: event.id, outcome: 'deleted', completedAt: expect.any(Number) } })
    // Make the durable retry due; its public completion boundary still owns deletion.
    await getDb().prepare('UPDATE account_deletion_requests SET next_attempt_at=0 WHERE user_id=?').run(user.id)
    const claim = await claimPendingAccountDeletion(user.id)
    if (!claim) throw new Error('Expected deletion retry claim')
    expect(await finishAccountDeletion(claim)).toBe(true)
    const replacement = await createLocalUserForTests('pre_delete_receipt', 'password123', 'Replacement')
    expect(replacement.id).not.toBe(user.id)
    expect((await pre.target('acknowledgements', { eventId: event.id, outcome: 'deleted' })).json).toEqual(acknowledged.json)
  })

  it('preserves prerelease sources on ordinary password change and revokes them all on password reset', async () => {
    const pre = prereleaseAuthorityRequests()
    const user = await createLocalUserForTests('pre_reset_sources', 'password123', 'Pre Reset')
    await getDb().prepare('UPDATE users SET email=?,email_verified_at=? WHERE id=?').run('pre-reset@example.test', Date.now(), user.id)
    await getDb().prepare('INSERT INTO beta_access(user_id,granted_at) VALUES(?,?)').run(user.id, Date.now())
    const one = await createSession(user.id), two = await createSession(user.id)
    const first = await pre.enter(one), second = await pre.enter(two)
    const changed = await requestJson('POST', '/api/auth/change-password', { oldPassword: 'password123', newPassword: 'changed-password' }, { Cookie: `${authCookieNames().session}=${one}` })
    expect(changed.status).toBe(200)
    for (const grantId of [first, second]) expect((await pre.status(grantId)).json).toMatchObject({ state: { source: { kind: 'active' } } })
    const mail = vi.spyOn(emailModule, 'sendEmail').mockResolvedValue(undefined)
    expect((await requestJson('POST', '/api/auth/password-reset/request', { identifier: 'pre_reset_sources' })).status).toBe(200)
    const link = mail.mock.calls[0]?.[0].text.match(/https:\/\/\S+/)?.[0]
    if (!link) throw new Error('Expected password reset link')
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('passwordResetToken')
    const reset = await requestJson('POST', '/api/auth/password-reset/complete', { token, password: 'reset-password', confirmPassword: 'reset-password' })
    expect(reset.status).toBe(200)
    for (const grantId of [first, second]) expect((await pre.status(grantId)).json).toMatchObject({ state: { source: { kind: 'invalid' }, grant: { kind: 'revoked' } } })
    const newCookie = cookiePairFromSetCookie(reset.headers['Set-Cookie'], authCookieNames().session)
    const nextToken = decodeURIComponent(newCookie.slice(newCookie.indexOf('=') + 1))
    expect((await pre.status(await pre.enter(nextToken))).json).toMatchObject({ state: { source: { kind: 'active' }, account: { kind: 'active', subject: { id: user.id } } } })
  })




  it('lets only a CSRF-checked formal administrator retire verified purged projections before later account deletion', async () => {
    const pre = prereleaseAuthorityRequests()
    vi.stubEnv('ADMIN_USERS', 'retirement_owner')
    const owner = await createLocalUserForTests('retirement_owner', 'password123', 'Owner')
    const ownerToken = await createSession(owner.id)
    const user = await createLocalUserForTests('retired_then_delete', 'password123', 'Retired target user')
    await getDb().prepare('INSERT INTO beta_access(user_id,granted_at) VALUES(?,?)').run(user.id, Date.now())
    const token = await createSession(user.id)
    await pre.enter(token)
    const endpoint = '/api/admin/prerelease-identity/lifecycle'
    const binding = { protocolVersion: 1, channel: 'prerelease', targetOrigin: 'https://pre.beta.test', generationId: '00000000-0000-4000-8000-000000000001' }
    const close = { ...binding, action: 'close', operationId: '10000000-0000-4000-8000-000000000001' }
    const ownerHeaders = { Cookie: `${authCookieNames().session}=${ownerToken}`, Origin: 'https://formal.example.test' }
    expect((await requestJson('POST', endpoint, close, pre.targetHeaders)).status).toBe(401)
    expect((await requestJson('POST', endpoint, close, { Cookie: `${authCookieNames().session}=${token}`, Origin: 'https://formal.example.test' })).status).toBe(403)
    expect((await requestJson('POST', endpoint, close, { Cookie: `${authCookieNames().session}=${ownerToken}`, Origin: '' })).status).toBe(403)
    expect((await requestJson('POST', endpoint, close, { ...ownerHeaders, Origin: 'https://evil.example' })).status).toBe(403)
    expect((await requestJson('POST', endpoint, close, ownerHeaders)).status).toBe(200)
    const retired = { ...binding, action: 'retire', operationId: '10000000-0000-4000-8000-000000000002', purgeReceiptSha256: 'a'.repeat(64) }
    const confirmed = await requestJson('POST', endpoint, retired, ownerHeaders)
    expect(confirmed.status).toBe(200)
    vi.stubEnv('PRERELEASE_APP_ORIGIN', '')
    const deletion = await requestJson('DELETE', '/api/auth/account', undefined, { Cookie: `${authCookieNames().session}=${token}` })
    expect(deletion.status).toBe(200)
    expect(deletion.json).toMatchObject({ ok: true, pending: false })
    expect(await validateSession(token ?? '')).toBeNull()
    const replacement = await createLocalUserForTests('retired_then_delete', 'password123', 'Replacement')
    expect(replacement.id).not.toBe(user.id)
    expect((await requestJson('POST', endpoint, retired, ownerHeaders)).json).toEqual(confirmed.json)
    expect((await requestJson('GET', `${endpoint}?targetOrigin=https%3A%2F%2Fpre.beta.test`, undefined, ownerHeaders)).json)
      .toMatchObject({ generation: { state: 'retired', retirement: confirmed.json.receipt } })
  })

})

describe('account Beta qualification', () => {
  beforeEach(() => { vi.stubEnv('PUBLIC_APP_ORIGIN', 'http://localhost') })
  afterEach(() => { vi.unstubAllEnvs() })
  it('computes current qualification for /me and keeps anonymous requests unauthorized', async () => {
    vi.stubEnv('DEV_EXPERIMENTAL_FEATURES', 'declared')
    vi.stubEnv('ADMIN_USERS', 'experimental_owner')
    const ordinary = await createLocalUserForTests('experimental_ordinary', 'test-password', 'Ordinary')
    const owner = await createLocalUserForTests('experimental_owner', 'test-password', 'Owner')
    const token = await createSession(ordinary.id)
    const ownerToken = await createSession(owner.id)
    const get = (value: string | null) => requestJson('GET', '/api/auth/me', undefined, value ? { Cookie: `${authCookieNames().session}=${value}` } : {})
    expect((await get(token)).json.user).toMatchObject({ betaAccess: false })
    expect((await get(ownerToken)).json.user).toMatchObject({ betaAccess: true })
    expect((await get(null)).status).toBe(401)
    await getDb().prepare('INSERT INTO beta_access(user_id,granted_by,granted_at) VALUES(?,?,?)').run(ordinary.id, owner.id, 1)
    expect((await get(token)).json.user).toMatchObject({ betaAccess: true })
    await getDb().prepare('DELETE FROM beta_access WHERE user_id=?').run(ordinary.id)
    expect((await get(token)).json.user).toMatchObject({ betaAccess: false })
    vi.stubEnv('DEV_EXPERIMENTAL_FEATURES', '')
    expect((await get(token)).json.user).toMatchObject({ betaAccess: false })
  })

  it('lets only administrators find and grant Beta access to email-unverified accounts', async () => {
    vi.stubEnv('ADMIN_USERS', 'beta_search_admin')
    const admin = await createLocalUserForTests('beta_search_admin', 'test-password', 'Beta Search Admin')
    const ordinary = await createLocalUserForTests('beta_search_ordinary', 'test-password', 'Ordinary')
    const unverified = await createLocalUserForTests('beta_unverified', 'test-password', 'Pending Email')
    await getDb().prepare('UPDATE users SET email=?,email_verified_at=NULL WHERE id=?').run('beta-unverified@example.com', unverified.id)
    const adminCookie = { Cookie: `${authCookieNames().session}=${await createSession(admin.id)}` }
    const ordinaryCookie = { Cookie: `${authCookieNames().session}=${await createSession(ordinary.id)}` }
    const regular = await requestJson('GET', '/api/lobby/players?prefix=beta_unverified', undefined, adminCookie)
    expect(regular.status).toBe(200)
    expect(regular.json).toEqual({ ok: true, players: [] })
    const selected = await requestJson('GET', '/api/lobby/players?prefix=beta_unverified&scope=beta-access', undefined, adminCookie)
    expect(selected.status).toBe(200)
    expect(selected.json).toEqual({ ok: true, players: [{ id: unverified.id, username: 'beta_unverified', displayName: 'Pending Email' }] })
    expect(selected.headers['Cache-Control']).toBe('no-store')
    const forbidden = await requestJson('GET', '/api/lobby/players?prefix=beta_unverified&scope=beta-access', undefined, ordinaryCookie)
    expect(forbidden.status).toBe(403)
    expect(forbidden.json).toEqual({ ok: false, code: 'admin_required' })
    expect((await requestJson('GET', '/api/lobby/players?prefix=beta_unverified&scope=beta-access')).status).toBe(401)
    expect((await requestJson('GET', '/api/lobby/players?prefix=b&scope=beta-access', undefined, adminCookie)).status).toBe(400)
    expect((await requestJson('GET', '/api/lobby/players?prefix=beta&scope=unknown', undefined, adminCookie)).status).toBe(400)
    expect((await requestJson('GET', '/api/lobby/players?prefix=beta_%25&scope=beta-access', undefined, adminCookie)).json)
      .toEqual({ ok: true, players: [] })
    const leaving = await createLocalUserForTests('beta_leaving', 'test-password', 'Leaving')
    expect((await requestJson('GET', '/api/lobby/players?prefix=beta_leaving&scope=beta-access', undefined, adminCookie)).json.players).toHaveLength(1)
    await getDb().prepare('INSERT INTO account_deletion_requests(user_id,requested_at,next_attempt_at) VALUES(?,?,?)').run(leaving.id, 1, Date.now() + 3_600_000)
    expect((await requestJson('GET', '/api/lobby/players?prefix=beta_leaving&scope=beta-access', undefined, adminCookie)).json)
      .toEqual({ ok: true, players: [] })
    const granted = await requestJson('PUT', '/api/admin/beta-access', { userId: unverified.id }, adminCookie)
    expect(granted.status).toBe(200)
    expect(granted.json.grants).toContainEqual({
      account: { id: unverified.id, username: 'beta_unverified', displayName: 'Pending Email' },
      grantedBy: { id: admin.id, username: 'beta_search_admin', displayName: 'Beta Search Admin' }, grantedAt: expect.any(Number),
    })
  })


})
