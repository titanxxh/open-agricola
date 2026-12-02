// @covers scripts/local-backend.ts scripts/typescript-runtime.mjs server/index.ts
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { Agent, get } from 'node:http'
import { connect, createServer, type Socket } from 'node:net'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { allocateTestPort } from '../../scripts/test-ports'
import { afterEach, expect, it } from 'vitest'
import type { StateUpdateEnvelope } from '../../shared/contract/protocol/game'
import type { ServerEvent } from '../../shared/contract/protocol/ws'
import { PostgresDatabase } from '../database/postgres'
import { BROWSER_TEST_ORIGIN, browserRequestHeaders } from './_helpers/browser-auth'
import { createFormalSoloRecording, SoloNetworkPeer } from './_helpers/formal-solo-network'
import { createTestDatabase, getTestDatabaseUrl } from './_helpers/postgres'
import { releaseAll } from './_helpers/release-all'

const cleanups: Array<() => void | Promise<void>> = []
afterEach(() => releaseAll(cleanups.splice(0).reverse()), 20_000)

async function postgresRelay() {
  const upstreamUrl = new URL(getTestDatabaseUrl())
  const host = upstreamUrl.hostname
  const port = Number(upstreamUrl.port || 5432)
  const sockets = new Set<Socket>()
  let hold: { query: string; entered: () => void; socket?: Socket } | undefined
  const proxy = createServer(downstream => {
    const upstream = connect(port, host)
    let tail = Buffer.alloc(0)
    for (const [a, b] of [[downstream, upstream], [upstream, downstream]]) {
      sockets.add(a)
      a.on('error', () => b.destroy())
      a.on('close', () => { sockets.delete(a); b.destroy() })
    }
    downstream.on('data', bytes => {
      if (hold && !hold.socket) {
        const scan = Buffer.concat([tail, bytes])
        if (scan.includes(hold.query)) {
          hold.socket = upstream
          upstream.pause()
          hold.entered()
        }
        tail = Buffer.from(scan.subarray(-(hold.query.length - 1)))
      }
      upstream.write(bytes)
    })
    upstream.on('data', bytes => downstream.write(bytes))
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const address = proxy.address()
  if (!address || typeof address === 'string') throw new Error('PG relay did not bind TCP')
  upstreamUrl.hostname = address.address
  upstreamUrl.port = String(address.port)
  cleanups.push(() => {
    for (const socket of sockets) socket.destroy()
    return new Promise<void>(resolve => proxy.close(() => resolve()))
  })
  return {
    url: upstreamUrl.href,
    hold(query: string) {
      const gate = Promise.withResolvers<void>()
      hold = { query, entered: gate.resolve }
      return Promise.race([
        gate.promise,
        sleep(8_000, undefined, { ref: false }).then(() => { throw new Error(`No test query matched ${query}`) }),
      ])
    },
    resume() {
      hold?.socket?.resume()
      hold = undefined
    },
  }
}

it('discards a PostgreSQL connection that completes its handshake after cancellation', async () => {
  const relay = await postgresRelay()
  const applicationName = 'shutdown-test-connecting'
  const db = new PostgresDatabase({ connectionString: relay.url, application_name: applicationName })
  cleanups.push(() => db.close())
  const entered = relay.hold(applicationName)
  const query = db.prepare('SELECT 1 AS value').get()
  const rejected = expect(query).rejects.toThrow()
  await entered
  db.abort()
  relay.resume()
  await rejected
  await db.close()
}, 15_000)

type Instance = { id: string; url: string }

async function fixture(databaseUrl = getTestDatabaseUrl(), timeoutMs = 4_000) {
  const db = await createTestDatabase()
  cleanups.push(() => db.close())
  const recording = await createFormalSoloRecording(db)
  cleanups.push(recording.close)
  const schema = await db.prepare('SELECT current_schema() AS name').get<{ name: string }>()
  if (!schema?.name.startsWith('test_')) throw new Error('Shutdown tests require a private schema')
  const port = await allocateTestPort({ span: 3 })
  const base = `http://127.0.0.1:${port}`
  const workers = () => db.prepare(
    "SELECT instance_id AS id,internal_url AS url FROM app_instances WHERE status='ready' AND lease_until > extract(epoch FROM clock_timestamp()) * 1000 ORDER BY internal_url",
  ).all<Instance>()

  async function start() {
    const parent = spawn(process.execPath, ['--import', './scripts/typescript-runtime.mjs', 'scripts/local-backend.ts'], {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH, NODE_ENV: 'test', TEST_SHUTDOWN_TIMEOUT_MS: String(timeoutMs),
        DATABASE_URL: databaseUrl, DATABASE_SCHEMA: schema?.name,
        ...recording.environment, S3_PREFIX: recording.prefix,
        REPLAY_VIEWER_BUILD_ID: recording.buildId, GAME_BUILD_ID: 'shutdown-network-test',
        APP_INSTANCES: '2', BACKEND_PORT: String(port), APP_BASE_PORT: String(port + 1), BACKEND_HOST: '127.0.0.1',
        PUBLIC_API_BASE: base, PUBLIC_APP_ORIGIN: BROWSER_TEST_ORIGIN,
        ALLOW_ANONYMOUS_WS: 'true', DEV_DRAFT_MODE: 'none', ENABLE_AUTH_TEST_HELPERS: '1',
        BUG_REPORTS_ENABLED: 'false', WORKSHOP_PR_ENABLED: 'false',
      },
    })
    const exit = Promise.withResolvers<{ code: number | null; signal: NodeJS.Signals | null }>()
    parent.once('error', exit.reject)
    parent.once('exit', (code, signal) => exit.resolve({ code, signal }))
    const records: Record<string, unknown>[] = []
    let output = ''
    for (const stream of [parent.stdout, parent.stderr]) {
      createInterface({ input: stream }).on('line', line => {
        output += line + '\n'
        if (!line.startsWith('{"event":"shutdown"')) return
        const value: unknown = JSON.parse(line)
        if (value && typeof value === 'object') records.push(Object.fromEntries(Object.entries(value)))
      })
    }
    cleanups.push(async () => {
      if (parent.pid && parent.exitCode === null && parent.signalCode === null) {
        try { process.kill(-parent.pid, 'SIGKILL') }
        catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) throw error
        }
        await exit.promise
      }
    })
    try {
      const readiness = expect.poll(() => output.includes('2 application instance(s), public entry'), { timeout: 20_000 }).toBe(true)
      await Promise.race([readiness, exit.promise.then(result => { throw new Error(`Supervisor exited: ${JSON.stringify(result)}`) })])
      expect(await workers()).toHaveLength(2)
    } catch (error) { throw new Error(output, { cause: error }) }

    async function leave() {
      parent.kill('SIGINT')
      const result = await Promise.race([exit.promise, sleep(timeoutMs + 2_000, null, { ref: false })])
      if (!result) throw new Error(`Supervisor did not exit\n${output}`)
      // The child's exit event can precede the final lines arriving on the pipe.
      await expect.poll(() => records.some(record => record.role === 'supervisor' && record.phase === 'shutdown'
        && ['end', 'timeout'].includes(String(record.status)))).toBe(true)
      return result
    }
    return { parent, records, leave }
  }

  const connectRoom = async (roomId: string, playerIndex = 0) => {
    const result = await fetch(base + '/api/rooms/locate', {
      method: 'POST',
      headers: { ...browserRequestHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, developmentSlot: true }),
    })
    expect(result.status).toBe(200)
    const route: { wsPath: string; roomId: string } = await result.json()
    const peer = await SoloNetworkPeer.connect(base.replace('http:', 'ws:') + route.wsPath, '')
    peer.socket.on('error', () => peer.socket.terminate())
    cleanups.push(() => peer.socket.terminate())
    peer.socket.send(JSON.stringify({ type: 'joinRoom', roomId: route.roomId, requestedPlayerIndex: playerIndex, name: `Seat ${playerIndex + 1}` }))
    const state = await peer.wait((event): event is StateUpdateEnvelope => event.type === 'stateUpdate')
    return { peer, state, route }
  }
  return { db, base, start, workers, connectRoom }
}

it('drains an accepted room write, closes both workers, and reloads the same receipt and room', async () => {
  const relay = await postgresRelay()
  const app = await fixture(relay.url, 10_000)
  const run = await app.start()
  const first = await app.connectRoom('dev2', 0)
  const second = await app.connectRoom('dev2', 1)
  // A random opening hand can trigger an occupation offer before the first action.
  const { state: seeded } = await first.peer.mutate({ type: 'newGame', seed: 428029 }, first.state)
  expect(seeded.payload.state.roundPhase).toBe('work')
  const health = await app.workers()
  const sandbox = await fetch(health[0]!.url + '/api/game/new-sandbox', {
    method: 'POST', headers: { ...browserRequestHeaders, 'Content-Type': 'application/json' }, body: '{}',
  })
  expect(sandbox.status).toBe(200)
  await sandbox.arrayBuffer()

  const agent = new Agent({ keepAlive: true })
  cleanups.push(() => agent.destroy())
  const checkIdle = () => new Promise<boolean>((resolve, reject) => {
    const request = get(health[0]!.url + '/api/health', { agent }, response => {
      response.resume()
      response.once('end', () => resolve(request.reusedSocket))
    })
    request.once('error', reject)
  })
  expect(await checkIdle()).toBe(false)
  expect(await checkIdle()).toBe(true)

  const actor = seeded.payload.state.currentPlayerIndex === 0 ? first : second
  actor.peer.socket.send(JSON.stringify({ type: 'getState', requestId: 'before-drain' }))
  const opening = await actor.peer.wait((event): event is StateUpdateEnvelope =>
    event.type === 'stateUpdate' && event.requestId === 'before-drain')
  expect(opening.roomId).toBe(seeded.roomId)
  const prepared = await actor.peer.prepare({ type: 'action', spaceId: 'forest' }, opening)
  const entered = relay.hold('INSERT INTO game_replay_steps')
  const receipt = actor.peer.wait((event): event is Extract<ServerEvent, { type: 'commandReceipt' }> =>
    event.type === 'commandReceipt' && event.requestId === prepared.requestId)
  actor.peer.socket.send(JSON.stringify(prepared.command))
  await Promise.race([entered, receipt.then(result => {
    throw new Error(`Command finished before reaching the replay write: ${JSON.stringify(result)}`)
  })])
  const finishing = Promise.all([receipt, run.leave()])
  void finishing.catch(() => {})
  try {
    await expect.poll(() => run.records, { timeout: 4_000 }).toContainEqual(expect.objectContaining({
      role: 'app', phase: 'http-and-background-work', status: 'end',
    }))
    const unavailable = await fetch(app.base + '/api/health').then(response => response.status, () => 'closed')
    expect([503, 'closed']).toContain(unavailable)
    expect((await app.workers()).map(instance => `/nodes/${instance.id}/ws`)).toContain(actor.route.wsPath)
    actor.peer.socket.send(JSON.stringify({ type: 'getState', requestId: 'during-drain' }))
  } finally { relay.resume() }
  const [result, leaving] = await finishing
  expect(result).toMatchObject({ status: 'completed', receipt: { outcome: { ok: true, roomVersion: opening.version + 1 } } })
  expect(leaving).toEqual({ code: 0, signal: null })
  expect(actor.peer.events).not.toContainEqual(expect.objectContaining({ requestId: 'during-drain' }))
  expect(run.records.filter(record => record.phase === 'child-exit').map(record => record.code)).toEqual([0, 0])
  expect(await app.workers()).toEqual([])

  const restarted = await app.start()
  const resumed = await app.connectRoom(opening.roomId, actor === first ? 0 : 1)
  expect(resumed.state.version).toBe(opening.version + 1)
  expect(resumed.state.payload.state.actionSpaces.find(space => space.id === 'forest')?.takenBy).toHaveLength(1)
  resumed.peer.socket.send(JSON.stringify({ type: 'getCommandReceipt', identity: prepared.identity, requestId: 'after-restart' }))
  const saved = await resumed.peer.wait((event): event is Extract<ServerEvent, { type: 'commandReceipt' }> =>
    event.type === 'commandReceipt' && event.requestId === 'after-restart')
  expect(saved).toMatchObject({ ...result, requestId: 'after-restart' })
  expect(await restarted.leave()).toEqual({ code: 0, signal: null })
}, 40_000)

it('closes an HTTP connection that becomes idle after admission closes', async () => {
  const relay = await postgresRelay()
  const app = await fixture(relay.url)
  const run = await app.start()
  const [first] = await app.workers()
  if (!first) throw new Error('Missing private HTTP listener')
  const entered = relay.hold('SELECT manifest_text FROM replay_viewer_builds')
  const response = fetch(first.url + '/api/health')
  const drained = Promise.all([response, entered])
  void drained.catch(() => {})
  await entered
  const stopping = run.leave()
  void stopping.catch(() => {})
  try {
    await expect.poll(() => run.records).toContainEqual(expect.objectContaining({
      role: 'app', slot: '0', phase: 'stop-admission', status: 'end',
    }))
  } finally { relay.resume() }
  const [health] = await drained
  expect(health.status).toBe(200)
  expect(await health.json()).toEqual({ ok: true })
  expect(await stopping).toEqual({ code: 0, signal: null })
}, 20_000)

it.each(['active-http', 'disconnected-http', 'background'] as const)(
  'cancels the PostgreSQL transport and reports the blocked phase for %s', async scenario => {
    const relay = await postgresRelay()
    const app = await fixture(relay.url)
    const run = await app.start()
    const abort = new AbortController()
    let request: Promise<Response | null> | undefined
    if (scenario === 'background') {
      await relay.hold('SELECT user_id FROM account_deletion_requests')
    } else {
      const entered = relay.hold('SELECT manifest_text FROM replay_viewer_builds')
      request = fetch(app.base + '/api/health', { signal: abort.signal }).catch(() => null)
      await entered
      if (scenario === 'disconnected-http') {
        abort.abort()
        expect(await request).toBeNull()
      }
    }

    expect(await run.leave()).toEqual({ code: 1, signal: null })
    expect(run.records).toContainEqual(expect.objectContaining({
      role: 'app', phase: 'http-and-background-work', status: 'timeout',
    }))
    expect(run.records.filter(record => record.phase === 'child-exit').map(record => record.code).sort()).toEqual([0, 1])
    if (request) {
      const response = await request
      expect(response?.status ?? 'closed').toBeOneOf([503, 'closed'])
      await response?.body?.cancel()
    }
  }, 30_000,
)

it('terminates an unresponsive WebSocket at the drain deadline', async () => {
  const app = await fixture()
  const run = await app.start()
  const [worker] = await app.workers()
  if (!worker) throw new Error('Missing private application listener')
  // At the same deadline, ingress destroys its own sockets and could close a proxied connection first.
  const peer = await SoloNetworkPeer.connect(worker.url.replace('http:', 'ws:') + '/ws', '')
  cleanups.push(() => peer.socket.terminate())
  peer.socket.pause()
  try {
    expect(await run.leave()).toEqual({ code: 1, signal: null })
    expect(run.records).toContainEqual(expect.objectContaining({ role: 'app', phase: 'websocket-close', status: 'timeout' }))
  } finally { peer.socket.resume() }
}, 25_000)

it('reaps a stuck worker after it loses its lease and replaces only that slot', async () => {
  const app = await fixture()
  const run = await app.start()
  const { peer, route } = await app.connectRoom('dev2')
  const before = await app.workers()
  const original = before.find(instance => route.wsPath === `/nodes/${instance.id}/ws`)
  if (!original) throw new Error('Expected a worker for the development room')
  const survivor = before.find(instance => instance.id !== original.id)
  peer.socket.pause()
  await app.db.prepare('UPDATE app_instances SET lease_until=0 WHERE instance_id=?').run(original.id)
  let pid: unknown
  await expect.poll(() => {
    pid = run.records.find(record => record.phase === 'child-watchdog' && record.status === 'begin')?.workerPid
    return pid
  }, { timeout: 8_000 }).toBeTypeOf('number')
  if (typeof pid !== 'number' || pid <= 1) throw new Error('Missing test worker pid')
  process.kill(pid, 'SIGSTOP')
  await expect.poll(() => run.records, { timeout: 8_000 }).toContainEqual(expect.objectContaining({
    phase: 'child-exit', workerPid: pid, code: null, signal: 'SIGKILL',
  }))
  await expect.poll(async () => (await app.workers()).filter(instance => instance.url === original.url).map(instance => instance.id),
    { timeout: 10_000 }).toEqual([expect.not.stringMatching(original.id)])
  expect(await app.workers()).toContainEqual(survivor)
  await expect.poll(async () => {
    try {
      const response = await fetch(original.url + '/api/health')
      await response.body?.cancel()
      return response.status
    } catch { return 0 }
  }, { timeout: 8_000 }).toBe(200)
  peer.socket.resume()
  const exit = await run.leave()
  expect(exit, JSON.stringify(run.records.filter(record => record.status !== 'begin'))).toEqual({ code: 0, signal: null })
}, 35_000)
