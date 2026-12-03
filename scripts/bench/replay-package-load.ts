import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { Agent, request } from 'node:http'
import { Pool } from 'pg'
import { WebSocket } from 'ws'
import { GameSession } from '../../server/game/authoritative-session.ts'
import { interactionRecipientPlayerId } from '../../shared/session/interaction-state-adapter.ts'
import { rehydrateState } from '../../shared/session/serialization.ts'
import { executeWorkloadCommand, type RoomWorkload } from './room-performance.ts'

/**
 * Plays seeded games over real WebSockets against a running isolated backend. It can
 * generate one package again and again, and let viewers scrub, at the same time.
 * Seed first with replay-package-load-seed.ts. Writes every sample to --output.
 */
const flag = (key: string, fallback: string) => process.argv.includes(key) ? process.argv[process.argv.indexOf(key) + 1]! : fallback
const prefix = flag('--prefix', ''), roomCount = Number(flag('--rooms', '8')), seconds = Number(flag('--seconds', '90'))
const rate = Number(flag('--action-rate', '0.45125')), warmup = Number(flag('--warmup-seconds', '15'))
const archive = flag('--generate', ''), viewers = Number(flag('--viewers', '0')), viewed = flag('--viewed', archive)
const output = flag('--output', '')
assert.ok(output && (prefix || roomCount === 0))
const base = `http://127.0.0.1:${process.env.BACKEND_PORT}`
const appPort = Number(process.env.APP_BASE_PORT)
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 })
const workload = JSON.parse(readFileSync(process.env.LOAD_WORKLOAD!, 'utf8')) as RoomWorkload

/** The recorded commands, each with the seat the live server accepts it from. */
const commands = (() => {
  const session = new GameSession(rehydrateState(structuredClone(workload.initial)))
  try {
    return workload.commands.flatMap(command => {
      if (command.type === 'restart') return []
      const ids = session.state.players.map(player => player.id)
      const recipient = interactionRecipientPlayerId(session.getInteraction(), ids)
      const actor = recipient === null ? session.state.currentPlayerIndex : ids.indexOf(recipient)
      const response = executeWorkloadCommand(session, { ...command, actor })
      assert.ok(response.ok, `${JSON.stringify(command)} from seat ${actor}: ${response.error}`)
      return [{ ...command, actor }]
    })
  } finally { session.dispose() }
})()
const sleep = (ms: number) => new Promise<void>(done => setTimeout(done, Math.max(0, ms)))

/** The public entry accepts only its configured host name. */
const host = new URL(process.env.PUBLIC_API_BASE!).host
const locate = (roomId: string, token: string) => new Promise<{ wsPath: string }>((resolve, reject) => {
  const req = request(`${base}/api/rooms/locate`, { method: 'POST', headers: { host, authorization: `Bearer ${token}`, 'content-type': 'application/json' } }, res => {
    let text = ''
    res.on('data', part => { text += part })
    res.on('end', () => res.statusCode === 200 ? resolve(JSON.parse(text)) : reject(new Error(text)))
  })
  req.on('error', reject)
  req.end(JSON.stringify({ roomId }))
})

/** The server may send about 1 MB per update; only its head and tail are read here. */
class Seat {
  version = 0
  private readonly waiting = new Map<string, (event: { type: string; text: string }) => void>()
  readonly socket: WebSocket
  scopeId = ''
  constructor(url: string) {
    this.socket = new WebSocket(url, { headers: { host } })
    this.socket.on('message', raw => {
      const text = raw.toString()
      const type = /"type":"(\w+)"/.exec(text.slice(0, 200))?.[1] ?? '?'
      if (type === 'stateUpdate') this.version = Number(/"version":(\d+)/.exec(text.slice(0, 400))?.[1] ?? this.version)
      const id = /"requestId":"([^"]+)"/.exec(text.slice(0, 600))?.[1] ?? /"requestId":"([^"]+)"/.exec(text.slice(-600))?.[1]
      if (id) this.waiting.get(`${type}:${id}`)?.({ type, text })
      if (id && type === 'error') for (const [key, resolve] of this.waiting) if (key.endsWith(id)) resolve({ type, text })
    })
  }
  wait(type: string, id: string, ms = 30_000): Promise<{ type: string; text: string }> {
    return new Promise((resolve, reject) => {
      const key = `${type}:${id}`
      const timer = setTimeout(() => { this.waiting.delete(key); reject(new Error(`timeout waiting for ${type}`)) }, ms)
      this.waiting.set(key, event => { clearTimeout(timer); this.waiting.delete(key); resolve(event) })
    })
  }
  send(body: object): void { this.socket.send(JSON.stringify(body)) }
  static async join(roomId: string, player: number): Promise<Seat> {
    const token = `${roomId}-u${player}-token`
    const route = await locate(roomId, token)
    const seat = new Seat(`${base.replace('http', 'ws')}${route.wsPath}`)
    await new Promise<void>((resolve, reject) => { seat.socket.once('open', () => resolve()); seat.socket.once('error', reject) })
    const authed = new Promise<void>(resolve => seat.socket.on('message', raw => { if (raw.toString().includes('"authOk"')) resolve() }))
    seat.send({ type: 'auth', token })
    await authed
    const scope = seat.wait('commandScope', 'scope')
    seat.send({ type: 'getCommandScope', clientCapabilities: [], requestId: 'scope' })
    seat.scopeId = (JSON.parse((await scope).text) as { scope: { scopeId: string } }).scope.scopeId
    const joined = new Promise<void>(resolve => seat.socket.on('message', raw => { if (raw.toString().startsWith('{"type":"stateUpdate"')) resolve() }))
    seat.send({ type: 'joinRoom', roomId, intent: 'resume', requestId: 'join' })
    await joined
    return seat
  }
}

type Play = { at: number; room: number; index: number; type: string; latencyMs: number; queueMs: number; error?: string }
const plays: Play[] = []
const closes: Array<{ at: number; room: number; code: number }> = []
let finished = false

async function playRoom(room: number, start: number, end: number): Promise<void> {
  const roomId = `${prefix}-${room}`
  const seats: Seat[] = []
  for (let player = 0; player < 4; player++) seats.push(await Seat.join(roomId, player))
  for (const seat of seats) seat.socket.on('close', code => { if (!finished) closes.push({ at: Date.now(), room, code }) })
  let due = start + room * 1000 / (roomCount * rate)
  for (const [index, command] of commands.entries()) {
    if (due >= end) break
    await sleep(due - Date.now())
    const seat = seats[command.actor]!
    const body = command.type === 'action' ? { type: 'action', spaceId: command.actionId }
      : command.type === 'choice' ? { type: 'choice', value: command.value, payload: command.payload }
        : command.type === 'selection' ? { type: 'commitSelection', playerIndex: command.actor, payload: command.payload }
          : { type: command.type }
    const requestId = randomUUID(), sentAt = Date.now(), started = performance.now()
    const update = seat.wait('stateUpdate', requestId)
    const receipt = seat.wait('commandReceipt', requestId)
    update.catch(() => {}); receipt.catch(() => {})
    seat.send({ ...body, requestId, commandContext: { scopeId: seat.scopeId, commandId: requestId, roomId, expectedVersion: Math.max(...seats.map(each => each.version)) } })
    const play: Play = { at: sentAt, room, index, type: command.type, latencyMs: 0, queueMs: Math.max(0, sentAt - due) }
    plays.push(play)
    try {
      // What the player waits for: the new state that answers this command.
      const event = await update
      play.latencyMs = performance.now() - started
      if (event.type === 'error') throw new Error(event.text.slice(0, 300))
      const outcome = (await receipt).text
      if (!outcome.includes('"ok":true')) throw new Error(outcome.slice(0, 300))
    } catch (error) { play.error = String(error); break }
    due += 1000 / rate
  }
  await sleep(end - Date.now())
  for (const seat of seats) { seat.socket.removeAllListeners('close'); seat.socket.terminate() }
}

// ── process samples ───────────────────────────────────────────────
const pidOf = (port: number): number | undefined => {
  try { return Number(execFileSync('lsof', ['-t', `-iTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' }).trim().split('\n')[0]) } catch { return undefined }
}
const pids = [pidOf(appPort), pidOf(appPort + 1)]
const status = (pid: number | undefined, key: string) => {
  try { return Number(new RegExp(`${key}:\\s+(\\d+)`).exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1] ?? 0) / 1024 } catch { return 0 }
}
/** The process that generates a package, if this instance is running one. */
const childrenOf = (pid: number | undefined): number[] => {
  try { return readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').split(' ').filter(Boolean).map(Number) } catch { return [] }
}
const cpuTicks = (pid: number | undefined) => {
  try { const part = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]!.split(' '); return Number(part[11]) + Number(part[12]) } catch { return 0 }
}
/** Busy share of the pinned CPUs, all processes of the machine included. */
const pinned = flag('--cpus', '0,1').split(',')
const hostTicks = () => readFileSync('/proc/stat', 'utf8').split('\n').filter(line => pinned.some(cpu => line.startsWith(`cpu${cpu} `)))
  .map(line => line.split(/\s+/).slice(1).map(Number)).reduce((sum, part) => {
    const all = part.slice(0, 8).reduce((a, b) => a + b, 0)
    return { all: sum.all + all, busy: sum.busy + all - part[3]! - part[4]! }
  }, { all: 0, busy: 0 })
const samples: Array<Record<string, unknown>> = []
async function sample(): Promise<void> {
  let failures = 0
  while (!finished) {
    const [a, b] = pids
    const entry: Record<string, unknown> = { t: Date.now(), rssMiB: [status(a, 'VmRSS'), status(b, 'VmRSS')], childMiB: [...childrenOf(a), ...childrenOf(b)].reduce((sum, pid) => sum + status(pid, 'VmRSS'), 0), cpuTicks: [cpuTicks(a), cpuTicks(b)], host: hostTicks() }
    try {
      const { rows } = await pool.query<{ left: string }>("SELECT lease_until - floor(extract(epoch FROM clock_timestamp()) * 1000) AS left FROM app_instances WHERE status = 'ready' AND lease_until > $1 ORDER BY instance_id", [begin])
      entry.leaseLeftMs = rows.map(row => Number(row.left))
    } catch (error) { entry.sampleError = String(error); failures++ }
    samples.push(entry)
    await sleep(250)
  }
  if (failures) console.error(`${failures} samples failed`)
}

// ── package generation ────────────────────────────────────────────
type Generation = { queuedAt: number; startedAt: number; finishedAt: number; attempts: number; status: string; by: string }
const generations: Generation[] = []
async function generate(until: number): Promise<void> {
  while (Date.now() < until) {
    const queuedAt = Date.now()
    await pool.query("UPDATE replay_package_jobs SET status='queued', attempts=0, claim_id=NULL, queued_at=$2, available_at=$2, finished_at=NULL WHERE room_id=$1", [archive, queuedAt])
    for (;;) {
      await sleep(250)
      const { rows: [job] } = await pool.query('SELECT * FROM replay_package_jobs WHERE room_id=$1', [archive])
      if (job.status === 'ready' || job.status === 'failed' || finished) {
        generations.push({ queuedAt, startedAt: Number(job.started_at), finishedAt: Number(job.finished_at), attempts: job.attempts, status: job.status, by: job.claimed_by })
        if (job.status === 'failed') console.error(job.last_error)
        break
      }
    }
    if (finished) return
  }
}

// ── viewers ───────────────────────────────────────────────────────
type Read = { at: number; viewer: number; kind: 'manifest' | 'segment'; status: number; ms: number; bytes: number }
const reads: Read[] = []
/** Each viewer has its own address, so the per-client limits apply as in production. */
const read = (viewer: number, kind: Read['kind'], path: string, abortAfter?: number) => new Promise<{ status: number; body: Buffer; retryAfter: number }>(resolve => {
  const at = Date.now(), started = performance.now()
  let answered = false
  const done = (code: number, body = Buffer.alloc(0), retryAfter = 0) => {
    if (answered) return
    answered = true
    reads.push({ at, viewer, kind, status: code, ms: performance.now() - started, bytes: body.length })
    resolve({ status: code, body, retryAfter })
  }
  const req = request(`${base}${path}`, { agent, headers: { host, 'x-forwarded-for': `10.1.${viewer >> 8}.${viewer & 255}` } }, res => {
    const parts: Buffer[] = []
    res.on('data', part => parts.push(part))
    res.on('end', () => done(res.statusCode!, Buffer.concat(parts), Number(res.headers['retry-after'] ?? 0)))
    res.on('error', () => {})
    res.on('close', () => { if (!res.complete) done(0) })
  })
  req.on('error', () => done(0))
  if (abortAfter !== undefined) setTimeout(() => req.destroy(), abortAfter)
  req.end()
})
const agent = new Agent({ keepAlive: true, maxSockets: 256 })
async function view(viewer: number, until: number): Promise<void> {
  await sleep(viewer * 20)
  while (Date.now() < until) {
    const manifest = await read(viewer, 'manifest', `/api/v1/replays/${viewed}/package/manifest`)
    if (manifest.status !== 200) { await sleep(Math.max(1, manifest.retryAfter) * 1000); continue }
    const { segments } = JSON.parse(manifest.body.toString()) as { segments: Array<{ segmentNo: number; contentHash: string }> }
    // Scrub: a jump four times per second, the pace of the Viewer's debounce. Every second jump is dropped early.
    for (let jump = 0; jump < 60 && Date.now() < until; jump++) {
      const segment = segments[Math.floor(Math.random() * segments.length)]!
      const answer = await read(viewer, 'segment', `/api/v1/replays/${viewed}/package/segments/${segment.segmentNo}/${segment.contentHash}`, jump % 2 ? 5 : undefined)
      await sleep(answer.status === 429 || answer.status === 503 ? Math.max(1, answer.retryAfter) * 1000 : 250)
    }
  }
}

const begin = Date.now() + 3000, end = begin + seconds * 1000
try {
  await pool.query('SELECT 1')
  const sampling = sample()
  const games = Array.from({ length: roomCount }, (_, room) => playRoom(room, begin, end))
  const extra = (async () => {
    await sleep(begin + warmup * 1000 - Date.now())
    await Promise.all([
      archive ? generate(end - 1000) : undefined,
      ...Array.from({ length: viewers }, (_, viewer) => view(viewer, end)),
    ])
  })()
  await Promise.all(games)
  await sleep(end - Date.now())
  finished = true
  await Promise.all([extra, sampling])
} finally {
  finished = true
  writeFileSync(output, JSON.stringify({ args: process.argv.slice(2), begin, end, warmup, pids, plays, closes, samples, generations, reads }))
  await pool.end()
  agent.destroy()
}
const measured = plays.filter(play => play.at >= begin + warmup * 1000 && !play.error).map(play => play.latencyMs).sort((x, y) => x - y)
const at = (values: number[], q: number) => Math.round(values[Math.min(values.length - 1, Math.ceil(values.length * q) - 1)] ?? 0)
const peak = (value: (entry: { rssMiB: number[]; childMiB: number }) => number) => Math.round(Math.max(...samples
  .filter(entry => Number(entry.t) >= begin + warmup * 1000).map(entry => value(entry as { rssMiB: number[]; childMiB: number }))))
console.log(JSON.stringify({ plays: measured.length, errors: plays.filter(play => play.error).map(play => play.error).slice(0, 3), closes: closes.length,
  p50: at(measured, 0.5), p95: at(measured, 0.95), p99: at(measured, 0.99), max: at(measured, 1),
  generations: generations.map(job => ({ s: (job.finishedAt - job.startedAt) / 1000, status: job.status, attempts: job.attempts })),
  peakMiB: { total: peak(entry => entry.rssMiB[0]! + entry.rssMiB[1]! + entry.childMiB), apps: peak(entry => entry.rssMiB[0]! + entry.rssMiB[1]!), child: peak(entry => entry.childMiB) },
  minLeaseLeftMs: Math.min(...samples.flatMap(entry => (entry.leaseLeftMs as number[] | undefined) ?? [])),
  reads: Object.fromEntries([...new Set(reads.map(item => `${item.kind} ${item.status}`))].map(key => [key, reads.filter(item => `${item.kind} ${item.status}` === key).length])) }))
