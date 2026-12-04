import { createHash, randomUUID } from 'node:crypto'
import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createTestDatabase } from '../../__tests__/_helpers/postgres'
import { testStorageEnvironment } from '../../__tests__/_helpers/objects'
import type { PostgresDatabase } from '../../database/postgres'
import type { ReplayGameState } from '../../../shared/contract/protocol/replay'
import { ReplayPackageSegmentDecoder } from '../../../shared/replay-package/decoder'
import type { ReplayPackageManifest } from '../../../shared/replay-package/format'
import { createReplayNameResolver } from '../../../shared/replay-package/names'
import { handleReplayRoute, ReplayBuildGate, ReplayReadLimiter } from '../../replay-routes'
import { ReplayResources } from '../../storage/replay-resources'
import { ResourceStore } from '../../storage/resource-store'
import { S3ObjectStore } from '../../storage/s3-store'
import { encodeReplayFrame, type JsonValue } from '../replay-codec'
import { removeReplay } from '../replay-removal'
import { queueMissingReplayPackages } from '../replay-package/job-store'
import { ReplayPackageStore } from '../replay-package/package-store'
import { ReplayPackageScheduler } from '../replay-package/scheduler'
import { expireReplayArchives } from '../replay-retention'
import { ReplayStore } from '../replay-store'

let db: PostgresDatabase
let resources: ReplayResources
let server: Server
let origin: string
let buildId: string
let segmentLimiter: ReplayReadLimiter

beforeEach(async () => {
  db = await createTestDatabase()
  resources = new ReplayResources(new ResourceStore(db, S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)))
  const index = Buffer.from('<!doctype html>')
  const viewer = Buffer.from(JSON.stringify({
    entrypoint: 'index.html', files: { 'index.html': createHash('sha256').update(index).digest('hex') },
  }))
  buildId = createHash('sha256').update(viewer).digest('hex')
  await resources.storage.stage(`replay-viewers/${buildId}/index.html`, index, 'text/html')
  await resources.publishViewer(buildId, viewer)
  segmentLimiter = new ReplayReadLimiter()
  const options = {
    resources, packages: new ReplayPackageStore(db), limiter: new ReplayReadLimiter(), segmentLimiter, gate: new ReplayBuildGate(),
  }
  server = createServer((req, res) => {
    void handleReplayRoute(req, res, new ReplayStore(db), options)
      .then((handled) => { if (!handled) { res.writeHead(404); res.end() } })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  await new Promise((done) => server.close(done))
  vi.unstubAllEnvs()
  await resources.storage.objects.clearPrefix()
  resources.storage.objects.close()
  await db.close()
})

const CARDS = [{ id: 'community-1', artUrl: null }]
const frame = (round: number): JsonValue => ({
  round,
  players: [{ id: 'p1', name: 'Original' }, { id: 'p2', name: 'Second' }],
  log: [{ key: 'x', playerId: 'p1', params: { player: 'Original' } }],
})

async function archive({ packageVersion = 1 as number | null, terminated = false, frames = [frame(1), frame(2), frame(3)] } = {}) {
  const now = Date.now()
  await db.prepare('INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run('game', terminated ? 'terminated' : 'completed', 'available', now, now)
  if (terminated) {
    await db.prepare(`INSERT INTO game_terminations (room_id, reason, intent, proposer_index, started_at, ended_at, round)
      VALUES ('game', 'solo_confirmation', 'end', 0, 1, ?, 1)`).run(now)
  } else {
    await db.prepare(`INSERT INTO game_results (room_id, started_at, finished_at, rounds_played, player_count, enable_community_deck,
      enable_parent_cards, enable_through_the_seasons, enable_farmers_of_the_moor) VALUES ('game', 1, ?, 14, 2, 0, 0, 0, 0)`).run(now)
  }
  for (const [seat, name] of ['Original', 'Second'].entries()) {
    if (terminated) {
      await db.prepare('INSERT INTO game_termination_players (room_id, player_index, display_name, agreed_at) VALUES (?, ?, ?, 1)').run('game', seat, name)
    } else {
      await db.prepare('INSERT INTO game_result_players (room_id, player_index, display_name, game_player_id, score) VALUES (?, ?, ?, ?, 0)')
        .run('game', seat, name, `p${seat + 1}`)
    }
  }
  await db.prepare(`INSERT INTO game_replays (room_id, schema_version, viewer_build_id, game_build_id, status, latest_step_no, custom_cards_json, created_at, package_version)
    VALUES ('game', 1, ?, 'game-build', 'completed', ?, ?, 1, ?)`).run(buildId, frames.length - 1, JSON.stringify(CARDS), packageVersion)
  const hashes: string[] = []
  let checkpoint = 0
  for (const [stepNo, value] of frames.entries()) {
    const step = encodeReplayFrame({ frame: value, previousFrame: frames[stepNo - 1] ?? null, stepNo, previousCheckpointStepNo: checkpoint })
    checkpoint = step.checkpointStepNo
    hashes.push(step.frameHash)
    await db.prepare('INSERT INTO game_replay_steps VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)').run(
      'game', stepNo, stepNo, step.checkpointStepNo, 'action', `{"step":${stepNo}}`, step.payloadKind, step.payloadGzip, step.frameHash, stepNo)
  }
  return hashes
}

async function generate() {
  await queueMissingReplayPackages(db)
  await new ReplayPackageScheduler(db, 'test').runDue()
}

type Reply = { status: number; headers: IncomingHttpHeaders; body: Buffer }
/** Plain HTTP, so the bytes are the ones on the wire; fetch would decompress them. */
const get = (path: string, headers: Record<string, string> = {}) => new Promise<Reply>((resolve, reject) => {
  httpRequest(origin + path, { headers }, (res) => {
    const chunks: Buffer[] = []
    res.on('data', (chunk: Buffer) => chunks.push(chunk))
    res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(chunks) }))
  }).on('error', reject).end()
})
const json = (reply: Reply) => JSON.parse(reply.body.toString())
const MANIFEST = '/api/v1/replays/game/package/manifest'
const manifest = async (): Promise<ReplayPackageManifest> => json(await get(MANIFEST))
const segmentPath = (value: ReplayPackageManifest, at = 0) =>
  `/api/v1/replays/game/package/segments/${value.segments[at]!.segmentNo}/${value.segments[at]!.contentHash}`
const storedSegment = async () =>
  (await db.prepare('SELECT payload_gzip FROM replay_package_segments').get<{ payload_gzip: Buffer }>())!.payload_gzip

it('serves everything playback needs, and the stored bytes without reading the archive', async () => {
  const hashes = await archive()
  await generate()
  // Nothing below can come from decoding the archive.
  await db.exec('DELETE FROM game_replay_steps')

  const reply = await get(MANIFEST)
  expect(reply.status).toBe(200)
  expect(reply.headers).toMatchObject({ 'cache-control': 'no-store', 'access-control-allow-origin': '*' })
  expect(reply.headers.etag).toBeUndefined()
  const value: ReplayPackageManifest = json(reply)
  expect(value).toMatchObject({
    ok: true, kind: 'replayPackageManifest', roomId: 'game', packageVersion: 1, schemaVersion: 1,
    viewerBuildId: buildId, gameBuildId: 'game-build', missingPrefix: false, firstStepNo: 0, lastStepNo: 2, unavailable: [],
    participants: [{ playerIndex: 0, displayName: 'Original' }, { playerIndex: 1, displayName: 'Second' }],
    customCards: CARDS,
  })
  expect(value.steps.map(({ frameHash, intent }) => ({ frameHash, intent })))
    .toEqual(hashes.map((frameHash, step) => ({ frameHash, intent: { step } })))

  const segment = await get(segmentPath(value), { 'Accept-Encoding': 'identity' })
  expect(segment.status).toBe(200)
  expect(segment.body.equals(await storedSegment())).toBe(true)
  expect(createHash('sha256').update(segment.body).digest('hex')).toBe(value.segments[0]!.contentHash)
  expect(segment.headers).toMatchObject({
    'content-encoding': 'gzip', 'content-type': 'application/json; charset=utf-8',
    'content-length': String(segment.body.length), 'cache-control': 'private, max-age=604800, immutable, no-transform',
    'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin',
  })
  expect(segment.headers['set-cookie']).toBeUndefined()

  const decoder = new ReplayPackageSegmentDecoder(gunzipSync(segment.body).toString())
  const resolve = createReplayNameResolver(value.participants)
  expect(resolve(decoder.frameAt(2))).toEqual(frame(3) as unknown as ReplayGameState)
  // A browser decodes the response itself.
  expect(await (await fetch(origin + segmentPath(value), { headers: { Origin: 'null' } })).json()).toMatchObject({ firstStepNo: 0 })
})

it('lists damaged and oversized positions', async () => {
  await archive({ frames: [frame(1), { ...frame(2) as object, filler: 'x'.repeat(21 * 1024 * 1024) } as JsonValue, frame(3)] })
  await db.prepare("UPDATE game_replay_steps SET frame_hash = ? WHERE step_no = 2").run('0'.repeat(64))
  await generate()
  expect((await manifest()).unavailable).toEqual([
    { firstStepNo: 1, lastStepNo: 1, reason: 'too_large' },
    { firstStepNo: 2, lastStepNo: 2, reason: 'damaged' },
  ])
})

it.each([
  ['completed', false, 'game_result_players'],
  ['terminated', true, 'game_termination_players'],
])('shows changed names of a %s game at the next manifest read without new segments', async (_case, terminated, table) => {
  await archive({ terminated })
  await generate()
  const before = await manifest()
  expect(before.participants.map(({ displayName }) => displayName)).toEqual(['Original', 'Second'])
  await db.prepare(`UPDATE ${table} SET display_name = 'Deleted player (seat 1)' WHERE player_index = 0`).run()
  const after = await manifest()
  expect(after).toEqual({ ...before, participants: [{ playerIndex: 0, displayName: 'Deleted player (seat 1)' }, before.participants[1]] })
})

it('answers preparing until the package is ready and unavailable after the final failure', async () => {
  await archive()
  const segment = `/api/v1/replays/game/package/segments/0/${'a'.repeat(64)}`
  const expectBoth = async (status: number, code: string, retryAfter: string | undefined) => {
    for (const path of [MANIFEST, segment]) {
      const reply = await get(path)
      expect([reply.status, json(reply).code, reply.headers['retry-after'], reply.headers['cache-control']])
        .toEqual([status, code, retryAfter, 'no-store'])
    }
  }
  await expectBoth(503, 'replay_preparing', '10')
  await queueMissingReplayPackages(db)
  await expectBoth(503, 'replay_preparing', '10')
  await db.exec("UPDATE replay_package_jobs SET status = 'running', claim_id = 'claim'")
  // Segments of an unfinished attempt are already stored; they stay private.
  await db.prepare("INSERT INTO replay_package_segments VALUES ('game', 0, ?, ?)").run('a'.repeat(64), Buffer.from('partial'))
  await expectBoth(503, 'replay_preparing', '10')
  await db.exec("UPDATE replay_package_jobs SET status = 'failed', claim_id = NULL")
  await expectBoth(404, 'replay_unavailable', undefined)
  // A database restored without packages, before its jobs are queued again.
  await db.exec("DELETE FROM replay_package_segments; UPDATE replay_package_jobs SET status = 'ready'")
  await expectBoth(503, 'replay_preparing', '10')
})

it('keeps old games on v1 only', async () => {
  await archive({ packageVersion: null })
  const reply = await get(MANIFEST)
  expect([reply.status, json(reply).code]).toEqual([404, 'replay_unavailable'])
  expect(json(await get('/api/v1/replays/game/manifest'))).toMatchObject({ ok: true, kind: 'replayManifest' })
  expect((await get('/api/v1/replays/game/segments/0')).status).toBe(200)
})

it.each(['queued', 'ready', 'failed'])('never decodes the archive of a game with a package for a request: %s', async (status) => {
  const hashes = await archive()
  await generate()
  await db.prepare('UPDATE replay_package_jobs SET status = ?').run(status)
  const urls = ['/api/v1/replays/game/segments/0', `/api/v1/replays/game/anchors/1?frame=${hashes[1]}`]
  for (const url of urls) {
    const reply = await get(url)
    expect([url, reply.status, json(reply).code]).toEqual([url, 404, 'replay_unavailable'])
  }
  await removeReplay(db, { roomId: 'game', reason: 'legal', resources: resources.storage })
  for (const url of urls) expect((await get(url)).status).toBe(410)
})

it('still verifies v1 anchors of a game without a package', async () => {
  const hashes = await archive({ packageVersion: null })
  expect((await get(`/api/v1/replays/game/anchors/1?frame=${hashes[1]}`)).status).toBe(200)
})

it.each([
  ['removal', 'context_removed', async () => { await removeReplay(db, { roomId: 'game', reason: 'legal', resources: resources.storage }) }],
  ['expiry', 'context_expired', async () => { await db.transaction(() => expireReplayArchives(db, Date.now() + 8 * 24 * 60 * 60 * 1000))() }],
])('refuses the manifest and known segment URLs after %s, also for cached copies', async (_case, code, end) => {
  await archive()
  await generate()
  const path = segmentPath(await manifest())
  const cached = await get(path)
  expect(cached.status).toBe(200)
  await end()
  for (const reply of [await get(MANIFEST), await get(path), await get(path, { 'If-None-Match': cached.headers.etag ?? '"x"' })]) {
    expect([reply.status, json(reply).code, reply.headers['cache-control']]).toEqual([410, code, 'no-store'])
    expect(reply.headers['content-encoding']).toBeUndefined()
  }
})

it('refuses unknown, active and malformed addresses', async () => {
  expect((await get(MANIFEST)).status).toBe(404)
  await archive()
  await generate()
  const path = segmentPath(await manifest())
  const wrongHash = await get(path.replace(/[a-f0-9]{64}$/, '0'.repeat(64)))
  expect([wrongHash.status, json(wrongHash).code]).toEqual([503, 'replay_segment_unavailable'])
  expect((await get(path.replace('/segments/0/', '/segments/99999999999999999999/'))).status).toBe(400)
  expect((await get(path.replace('/segments/0/', '/segments/9999999999/'))).status).toBe(400)
  expect((await get(MANIFEST.replace('game', 'bad%20id'))).status).toBe(400)
  await db.exec("UPDATE game_contexts SET lifecycle = 'active', phase = 'playing', replay_status = NULL")
  for (const url of [MANIFEST, path]) expect([(await get(url)).status, json(await get(url)).code]).toEqual([409, 'context_changed'])
})

it('reports a missing locked viewer like v1', async () => {
  await archive()
  await generate()
  await db.prepare('UPDATE game_replays SET viewer_build_id = ?').run('f'.repeat(64))
  const reply = await get(MANIFEST)
  expect([reply.status, json(reply).code]).toEqual([503, 'viewer_unavailable'])
})

it('counts package segments in the v1 segment quota and manifests outside it', async () => {
  await archive()
  await generate()
  const path = segmentPath(await manifest())
  vi.stubEnv('DISABLE_RATE_LIMIT', '0')
  for (let read = 0; read < 239; read++) segmentLimiter.check('127.0.0.1')
  expect((await get(path)).status).toBe(200)
  const refused = await get(path)
  expect([refused.status, json(refused).code]).toEqual([429, 'rate_limited'])
  expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
  expect((await get('/api/v1/replays/game/segments/0')).status).toBe(429)
  expect((await get(MANIFEST)).status).toBe(200)
})
