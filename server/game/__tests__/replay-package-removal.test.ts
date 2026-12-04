import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { testStorageEnvironment } from '../../__tests__/_helpers/objects'
import { createTestDatabase } from '../../__tests__/_helpers/postgres'
import type { PostgresDatabase } from '../../database/postgres'
import { cleanExpiredSessions } from '../../db'
import { ResourceStore } from '../../storage/resource-store'
import { objectHash, S3ObjectStore } from '../../storage/s3-store'
import { encodeReplayFrame, type JsonValue } from '../replay-codec'
import {
  claimReplayPackageJob,
  queueMissingReplayPackages,
  ReplayPackageClaimLostError,
  saveReplayPackageSegment,
} from '../replay-package/job-store'
import { generateReplayPackage } from '../replay-package/package-generator'
import { ReplayPackageScheduler } from '../replay-package/scheduler'
import { applyReplayRemovalLedger, removeReplay, type ReplayRemovalOptions } from '../replay-removal'

const DAY = 24 * 60 * 60 * 1000
/** A clock at which every test game is still within retention, so only its context can stop a job. */
const BEFORE_CUTOFF = Date.now() - 5 * DAY
const ASSET = 'c'.repeat(64)
const SEGMENT = { segmentNo: 0, contentHash: 'h', payloadGzip: Buffer.from('x') }
let objects: S3ObjectStore
let databases: PostgresDatabase[]
let db: PostgresDatabase

const openDatabase = async () => {
  const opened = await createTestDatabase()
  databases.push(opened)
  return opened
}

beforeEach(async () => {
  databases = []
  objects = S3ObjectStore.fromEnv(testStorageEnvironment(), `test/${randomUUID()}/`)
  db = await openDatabase()
})
afterEach(async () => {
  for (const opened of databases) await opened.close()
  await objects.clearPrefix()
  objects.close()
})

/** An ended game with a queued package job. */
async function endedGame(roomId: string, { target = db, endedAt = Date.now() - DAY, steps = 2, customCards = '[]' } = {}) {
  await target.prepare("INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, 'completed', 'available', 1, 1)").run(roomId)
  await target.prepare(`INSERT INTO game_results (room_id, started_at, finished_at, rounds_played, player_count, enable_community_deck,
    enable_parent_cards, enable_through_the_seasons, enable_farmers_of_the_moor) VALUES (?, 1, ?, 14, 2, 0, 0, 0, 0)`).run(roomId, endedAt)
  await target.prepare(`INSERT INTO game_replays (room_id, schema_version, viewer_build_id, game_build_id, status, latest_step_no, custom_cards_json, created_at, completed_at, package_version)
    VALUES (?, 1, 'viewer', 'game', 'completed', ?, ?, 1, ?, 1)`).run(roomId, steps - 1, customCards, endedAt)
  let previousFrame: JsonValue | null = null
  let previousCheckpointStepNo = 0
  for (let stepNo = 0; stepNo < steps; stepNo++) {
    const frame: JsonValue = { players: [], log: [], stepNo }
    const encoded = encodeReplayFrame({ frame, previousFrame, stepNo, previousCheckpointStepNo })
    previousFrame = frame
    previousCheckpointStepNo = encoded.checkpointStepNo
    await target.prepare(`INSERT INTO game_replay_steps VALUES (?, ?, ?, ?, 0, 'action', '{}', ?, ?, ?, 1)`)
      .run(roomId, stepNo, stepNo, encoded.checkpointStepNo, encoded.payloadKind, encoded.payloadGzip, encoded.frameHash)
  }
  await queueMissingReplayPackages(target)
}

const TABLES = ['replay_package_jobs', 'replay_packages', 'replay_package_segments'] as const
async function packageRows(roomId: string, target = db) {
  const rows: Record<string, number> = {}
  for (const table of TABLES) {
    rows[table] = (await target.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE room_id = ?`).get<{ count: number }>(roomId))!.count
  }
  return rows
}
const NOTHING = { replay_package_jobs: 0, replay_packages: 0, replay_package_segments: 0 }
const PUBLISHED = { replay_package_jobs: 1, replay_packages: 1, replay_package_segments: 1 }

const generateAll = (target = db) => new ReplayPackageScheduler(target, 'test').runDue()
const remove = (options: Partial<ReplayRemovalOptions> = {}, target = db) =>
  removeReplay(target, { roomId: 'game', reason: 'removed', resources: new ResourceStore(target, objects), ...options })
const expire = async () => {
  await db.prepare("UPDATE game_results SET finished_at = ? WHERE room_id = 'game'").run(Date.now() - 8 * DAY)
  await cleanExpiredSessions(db)
}
/** A report on step 1 keeps the archive header and its steps past the retention window. */
const keepEvidence = () => db.prepare(`INSERT INTO bug_reports (submission_id, room_id, player_index, lifecycle, room_version, step_no, frame_hash,
  evidence_expires_at, submitted_at, created_at, updated_at) VALUES ('report', 'game', 0, 'completed', 1, 1, ?, ?, 1, 1, 1)`)
  .run(ASSET, Date.now() + DAY)
const headerExists = async () => !!(await db.prepare("SELECT 1 FROM game_replays WHERE room_id = 'game'").get())

const deletions: [string, () => Promise<unknown>][] = [
  ['removal', () => remove()],
  ['expiry', expire],
  ['expiry that keeps bug evidence', async () => { await keepEvidence(); await expire() }],
]

describe('a published package', () => {
  it('is deleted seven days after the game, while fresh packages stay', async () => {
    await endedGame('game')
    await endedGame('fresh', { endedAt: Date.now() - 6 * DAY })
    await generateAll()
    expect(await packageRows('game')).toEqual(PUBLISHED)
    await expire()
    expect(await packageRows('game')).toEqual(NOTHING)
    expect(await packageRows('fresh')).toEqual(PUBLISHED)
  })

  it('is deleted at expiry even when bug evidence keeps the archive', async () => {
    await endedGame('game')
    await generateAll()
    await keepEvidence()
    await expire()
    expect(await headerExists()).toBe(true)
    expect(await packageRows('game')).toEqual(NOTHING)
    await queueMissingReplayPackages(db, BEFORE_CUTOFF)
    expect(await packageRows('game')).toEqual(NOTHING)
  })

  it.each<[string, Partial<ReplayRemovalOptions>]>([
    ['an admin removal', { reason: 'removed' }],
    ['a moderation removal', { reason: 'moderation' }],
    ['a legal removal', { reason: 'legal' }],
    ['a legal removal that erases the result', { reason: 'legal', eraseResult: true }],
  ])('is deleted by %s', async (_name, options) => {
    await endedGame('game')
    await generateAll()
    await remove(options)
    expect(await packageRows('game')).toEqual(NOTHING)
    await queueMissingReplayPackages(db, BEFORE_CUTOFF)
    expect(await packageRows('game')).toEqual(NOTHING)
  })

  it('is deleted for every game that uses offending content', async () => {
    const customCards = JSON.stringify([{ artUrl: `/replay-assets/${ASSET}` }])
    await endedGame('game', { customCards })
    await endedGame('other', { customCards })
    await endedGame('unrelated')
    await generateAll()
    await remove({ reason: 'moderation', assetHash: ASSET })
    expect(await packageRows('game')).toEqual(NOTHING)
    expect(await packageRows('other')).toEqual(NOTHING)
    expect(await packageRows('unrelated')).toEqual(PUBLISHED)
  })
})

describe.each(deletions)('%s', (_name, deleteReplay) => {
  beforeEach(() => endedGame('game'))

  it('cancels a job that has not started', async () => {
    await deleteReplay()
    expect(await packageRows('game')).toEqual(NOTHING)
    await generateAll()
    expect(await packageRows('game')).toEqual(NOTHING)
  })

  it('cancels a running attempt', async () => {
    const job = (await claimReplayPackageJob(db, 'one'))!
    await saveReplayPackageSegment(db, job, SEGMENT)
    await deleteReplay()
    expect(await packageRows('game')).toEqual(NOTHING)
    await expect(saveReplayPackageSegment(db, job, { ...SEGMENT, segmentNo: 1 })).rejects.toThrow(ReplayPackageClaimLostError)
    expect(await packageRows('game')).toEqual(NOTHING)
  })
})

/** Waits until exactly this many sessions of the test schema wait for a lock. */
async function waitForBlocked(count: number) {
  for (const until = Date.now() + 10_000; Date.now() < until;) {
    const { blocked } = (await db.prepare(`
      SELECT COUNT(DISTINCT held.pid) AS blocked
      FROM pg_locks AS held
      JOIN pg_class AS relation ON relation.oid = held.relation
      JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = current_schema() AND cardinality(pg_blocking_pids(held.pid)) > 0
    `).get<{ blocked: number }>())!
    if (blocked === count) return
    await new Promise((done) => setTimeout(done, 5))
  }
  throw new Error(`Expected ${count} blocked sessions`)
}

/** Holds the row lock of one statement until released. */
async function holdLock(sql: string) {
  let release!: () => void
  let held!: () => void
  const released = new Promise<void>((resolve) => { release = resolve })
  const ready = new Promise<void>((resolve) => { held = resolve })
  const done = db.transaction(async () => {
    await db.exec(sql)
    held()
    await released
  })()
  await Promise.race([ready, done])
  return async () => { release(); await done }
}
const HOLD_DELETION = "SELECT 1 FROM game_replay_steps WHERE room_id = 'game' FOR UPDATE; SELECT 1 FROM game_replays WHERE room_id = 'game' FOR UPDATE"
const LOCK_JOB = "SELECT 1 FROM replay_package_jobs WHERE room_id = 'game' FOR UPDATE"

describe.each(deletions)('%s racing a running generation', (name, deleteReplay) => {
  beforeEach(() => endedGame('game'))

  // Either side may reach the job row first. Deleting before touching the context deadlocks here.
  it.each([['the deletion', true], ['the segment write', false]])('leaves nothing when %s reaches the job first', async (_first, deletionFirst) => {
    const job = (await claimReplayPackageJob(db, 'one'))!
    const unlock = await holdLock(LOCK_JOB)
    const run = [deleteReplay, () => saveReplayPackageSegment(db, job, SEGMENT)]
    if (!deletionFirst) run.reverse()
    const first = run[0]!()
    await waitForBlocked(1)
    const second = run[1]!()
    await waitForBlocked(2)
    const settled = Promise.allSettled([first, second])
    await unlock()
    const results = await settled
    const [deletion, write] = deletionFirst ? results : [results[1]!, results[0]!]
    expect(deletion).toMatchObject({ status: 'fulfilled' })
    if (deletionFirst) expect(write).toMatchObject({ status: 'rejected', reason: expect.any(ReplayPackageClaimLostError) })
    else expect(write).toMatchObject({ status: 'fulfilled' })
    expect(await packageRows('game')).toEqual(NOTHING)
  })

  it('does not queue a missing job again behind the deletion', async () => {
    await db.exec('DELETE FROM replay_package_jobs')
    // The deletion stops after it wrote the context and before it commits.
    const unlock = await holdLock(HOLD_DELETION)
    const deletion = deleteReplay()
    await waitForBlocked(1)
    const queue = queueMissingReplayPackages(db, BEFORE_CUTOFF)
    await waitForBlocked(2)
    const settled = Promise.allSettled([deletion, queue])
    await unlock()
    expect(await settled).toMatchObject([{ status: 'fulfilled' }, { status: 'fulfilled', value: 0 }])
    expect(await packageRows('game')).toEqual(NOTHING)
  })

  it('stops the real generator when the deletion reaches the context first', async () => {
    const job = (await claimReplayPackageJob(db, 'one'))!
    // The deletion stops after it wrote the context and before it commits.
    const unlock = await holdLock(HOLD_DELETION)
    const deletion = deleteReplay()
    await waitForBlocked(1)
    const generation = generateReplayPackage(db, job, new AbortController().signal)
    await Promise.race([waitForBlocked(2), generation])
    const settled = Promise.allSettled([deletion, generation])
    await unlock()
    const [deleted, generated] = await settled
    expect(deleted, name).toMatchObject({ status: 'fulfilled' })
    expect(generated, name).toMatchObject({ status: 'rejected', reason: expect.any(ReplayPackageClaimLostError) })
    expect(await packageRows('game')).toEqual(NOTHING)
  })

  it('leaves nothing when the real generator is writing a segment', async () => {
    const job = (await claimReplayPackageJob(db, 'one'))!
    await db.exec(`CREATE TABLE segment_gate (open INTEGER); INSERT INTO segment_gate VALUES (1);
      CREATE FUNCTION wait_at_gate() RETURNS trigger AS $$ BEGIN PERFORM 1 FROM segment_gate FOR SHARE; RETURN NEW; END; $$ LANGUAGE plpgsql;
      CREATE TRIGGER wait_at_gate AFTER INSERT ON replay_package_segments FOR EACH ROW EXECUTE FUNCTION wait_at_gate();`)
    const unlock = await holdLock('SELECT 1 FROM segment_gate FOR UPDATE')
    const generation = generateReplayPackage(db, job, new AbortController().signal).then(() => null, (error: unknown) => error)
    await Promise.race([waitForBlocked(1), generation])
    const deletion = deleteReplay()
    await waitForBlocked(2)
    await unlock()
    await deletion
    // PostgreSQL may let the publish step pass the waiting deletion. Then the
    // package exists for a moment, and the deletion removes it with the rest.
    const error = await generation
    if (error !== null) expect(error, name).toBeInstanceOf(ReplayPackageClaimLostError)
    expect(await packageRows('game')).toEqual(NOTHING)
  })
})

describe('ledger replay after a restore', () => {
  it.each(['published', 'running', 'queued'])('deletes a restored package that is %s', async (state) => {
    const restored = await openDatabase()
    await endedGame('game')
    await endedGame('game', { target: restored })
    await endedGame('kept', { target: restored })
    await generateAll()
    if (state === 'published') await generateAll(restored)
    const job = state === 'running' ? await claimReplayPackageJob(restored, 'one') : null
    if (job) await saveReplayPackageSegment(restored, job, SEGMENT)
    await remove({ reason: 'legal' })

    await applyReplayRemovalLedger(restored, { resources: new ResourceStore(restored, objects) })
    expect(await packageRows('game', restored)).toEqual(NOTHING)
    expect((await packageRows('kept', restored)).replay_package_jobs).toBe(1)
    if (job) await expect(saveReplayPackageSegment(restored, job, SEGMENT)).rejects.toThrow(ReplayPackageClaimLostError)
    await generateAll(restored)
    expect(await packageRows('game', restored)).toEqual(NOTHING)
    expect(await packageRows('kept', restored)).toEqual(PUBLISHED)
  })

  it('deletes packages of restored games found through a content takedown', async () => {
    const customCards = JSON.stringify([{ artUrl: `/replay-assets/${ASSET}` }])
    const restored = await openDatabase()
    await endedGame('game', { customCards })
    await endedGame('restored-only', { target: restored, customCards })
    await generateAll(restored)
    await remove({ reason: 'moderation', assetHash: ASSET })
    await applyReplayRemovalLedger(restored, { resources: new ResourceStore(restored, objects) })
    expect(await packageRows('restored-only', restored)).toEqual(NOTHING)
  })
})

const artwork = Buffer.from('batch takedown fixture')
const batchHash = objectHash(artwork)
const assetKey = `replay-assets/${batchHash}`
const batchRooms = ['game', 'z-game']
const removalEntry = (roomId: string) => ({
  version: 1 as const, roomId, reason: 'moderation' as const, removedAt: 123, assetHashes: [batchHash], eraseResult: false,
})
const resources = () => new ResourceStore(db, objects)
const applyLedger = () => applyReplayRemovalLedger(db, { resources: resources() })
const removeAsset = () => remove({ reason: 'moderation', assetHash: batchHash })

async function prepareBatch({ discovered = false } = {}) {
  const customCards = JSON.stringify([{ artUrl: `/replay-assets/${batchHash}` }])
  await resources().stage(assetKey, artwork, 'image/webp')
  for (const roomId of batchRooms) {
    await endedGame(roomId, { customCards })
    await resources().reference('replay', roomId, [assetKey])
  }
  await endedGame('kept')
  if (discovered) {
    await endedGame('recorded')
    await resources().ledger.append({ version: 1, entries: [removalEntry('recorded')],
      assetTakedowns: [{ hash: batchHash, reason: 'moderation', removedAt: 123 }] })
  }
  await generateAll()
}

async function expectBatchRemoved() {
  for (const roomId of batchRooms) {
    expect(await db.prepare('SELECT lifecycle FROM game_contexts WHERE room_id=?').get(roomId)).toEqual({ lifecycle: 'removed' })
    expect(await packageRows(roomId)).toEqual(NOTHING)
  }
  expect(await queueMissingReplayPackages(db, BEFORE_CUTOFF)).toBe(0)
  expect(await packageRows('kept')).toEqual(PUBLISHED)
  expect(await objects.get(assetKey)).toBeNull()
}

describe.each(['recorded entries', 'offending asset', 'restored references'] as const)('%s racing expiry', (route) => {
  it.each(['expiry', 'removal'] as const)('locks rooms in order when %s arrives first', async (first) => {
    await prepareBatch({ discovered: route === 'restored references' })
    if (route === 'recorded entries') {
      // The last room in database order was the first room recorded in the ledger.
      await resources().ledger.append({ version: 1, entries: [...batchRooms].reverse().map(removalEntry), assetTakedowns: [] })
    }
    await db.prepare('UPDATE game_results SET finished_at=? WHERE room_id = ANY(?::text[])').run(Date.now() - 8 * DAY, batchRooms)
    // The first room is historical cleanup work. The second room becomes due this sweep.
    await db.exec("UPDATE game_contexts SET replay_status='expired' WHERE room_id='game'")
    const removeBatch = route === 'offending asset' ? removeAsset : applyLedger
    const expireBatch = () => cleanExpiredSessions(db)
    const ordered = first === 'expiry' ? [expireBatch, removeBatch] : [removeBatch, expireBatch]
    const release = await holdLock("SELECT room_id FROM game_contexts WHERE room_id='z-game' FOR UPDATE")
    const writers: Promise<PromiseSettledResult<unknown>[]>[] = []
    try {
      writers.push(Promise.allSettled([ordered[0]!()]))
      await waitForBlocked(1)
      // A writer waiting on z-game must already own game, even before touching its children.
      await expect(db.prepare("SELECT room_id FROM game_contexts WHERE room_id='game' FOR NO KEY UPDATE NOWAIT").get())
        .rejects.toMatchObject({ code: '55P03' })
      writers.push(Promise.allSettled([ordered[1]!()]))
      await waitForBlocked(2)
    } finally {
      await release()
      await Promise.all(writers)
    }
    for (const writer of writers) expect(await writer).toMatchObject([{ status: 'fulfilled' }])
    await expectBatchRemoved()
    const batches = await resources().ledger.read()
    expect(batches.flatMap(batch => batch.entries).map(entry => entry.roomId).sort())
      .toEqual(route === 'restored references' ? ['game', 'recorded', 'z-game'] : batchRooms)
    expect(batches.flatMap(batch => batch.assetTakedowns)).toHaveLength(route === 'recorded entries' ? 0 : 1)
  })
})

// A sequence counts attempts across rollbacks. The trigger reports an injected SQLSTATE
// after real SQL has deleted the header, so these cases do not depend on PostgreSQL choosing a victim.
async function failHeaderDeletion(attempts: number, code: '40P01' | '23514') {
  await db.exec(`CREATE SEQUENCE removal_attempt;
    CREATE FUNCTION fail_attempt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF nextval('removal_attempt') <= ${attempts} THEN RAISE EXCEPTION 'injected removal failure' USING ERRCODE = '${code}'; END IF;
      RETURN OLD;
    END $$;
    CREATE TRIGGER fail_attempt AFTER DELETE ON game_replays FOR EACH ROW
      WHEN (OLD.room_id = 'z-game') EXECUTE FUNCTION fail_attempt()`)
}

it('retries only the database part of a recorded asset takedown', async () => {
  await prepareBatch()
  await failHeaderDeletion(1, '40P01')
  let timestamps = 0
  const result = await remove({ reason: 'moderation', assetHash: batchHash, now: () => ++timestamps })
  expect(result.roomIds).toEqual(batchRooms)
  expect(timestamps).toBe(1)
  expect(await db.prepare('SELECT last_value FROM removal_attempt').get()).toEqual({ last_value: 2 })
  expect(await resources().ledger.read()).toEqual([{ version: 1,
    entries: batchRooms.map(id => ({ ...removalEntry(id), removedAt: 1 })),
    assetTakedowns: [{ hash: batchHash, reason: 'moderation', removedAt: 1 }] }])
  await expectBatchRemoved()
})

it('keeps the first restored batch committed and resumes the failed discovery from the durable ledger', async () => {
  await prepareBatch({ discovered: true })
  await failHeaderDeletion(3, '40P01')
  await expect(applyLedger()).rejects.toMatchObject({ code: '40P01', message: 'injected removal failure' })
  expect(await db.prepare('SELECT last_value FROM removal_attempt').get()).toEqual({ last_value: 3 })
  expect(await packageRows('recorded')).toEqual(NOTHING)
  expect(await db.prepare("SELECT lifecycle FROM game_contexts WHERE room_id='recorded'").get()).toEqual({ lifecycle: 'removed' })
  for (const id of batchRooms) expect(await packageRows(id)).toEqual(PUBLISHED)
  const ledger = await resources().ledger.read()
  expect(ledger).toHaveLength(2)
  expect(ledger[1]).toEqual({ version: 1, entries: batchRooms.map(removalEntry), assetTakedowns: [] })
  expect(await resources().ledger.isHashRemoved(batchHash)).toBe(true)
  expect(await objects.get(assetKey)).toMatchObject({ body: artwork })
  expect(await resources().read(assetKey)).toBeNull()
  expect(await db.prepare('SELECT blocked FROM stored_objects WHERE object_key=?').get(assetKey)).toEqual({ blocked: true })
  await applyLedger()
  expect(await resources().ledger.read()).toEqual(ledger)
  await expectBatchRemoved()
})

it('surfaces a non-deadlock database error so the saved asset takedown can be replayed', async () => {
  await prepareBatch()
  await failHeaderDeletion(1, '23514')
  await expect(removeAsset()).rejects.toMatchObject({ code: '23514' })
  expect(await db.prepare('SELECT last_value FROM removal_attempt').get()).toEqual({ last_value: 1 })
  for (const id of batchRooms) expect(await packageRows(id)).toEqual(PUBLISHED)
  const ledger = await resources().ledger.read()
  expect(ledger).toHaveLength(1)
  expect(await resources().ledger.isHashRemoved(batchHash)).toBe(true)
  expect(await objects.get(assetKey)).toMatchObject({ body: artwork })
  expect(await resources().read(assetKey)).toBeNull()
  expect(await db.prepare('SELECT blocked FROM stored_objects WHERE object_key=?').get(assetKey)).toEqual({ blocked: true })
  await applyLedger()
  expect(await resources().ledger.read()).toEqual(ledger)
  await expectBatchRemoved()
})

it('rolls back the earlier maintenance work when replay expiry fails', async () => {
  await endedGame('game')
  await generateAll()
  await db.exec("INSERT INTO request_rate_limits VALUES ('test','expired',1,1)")
  const release = await holdLock("SELECT room_id FROM game_contexts WHERE room_id='game' FOR UPDATE")
  await db.exec("UPDATE game_results SET finished_at=1 WHERE room_id='game'")
  try {
    const sweep = db.transaction(async () => {
      await db.exec("SET LOCAL lock_timeout = '500ms'")
      await cleanExpiredSessions(db)
    })()
    const result = expect(sweep).rejects.toMatchObject({ code: '55P03' })
    await waitForBlocked(1)
    await result
  } finally { await release() }
  expect(await db.prepare("SELECT count(*) AS n FROM request_rate_limits WHERE subject='expired'").get()).toEqual({ n: 1 })
  expect(await packageRows('game')).toEqual(PUBLISHED)
  await cleanExpiredSessions(db)
  expect(await db.prepare("SELECT count(*) AS n FROM request_rate_limits WHERE subject='expired'").get()).toEqual({ n: 0 })
  expect(await packageRows('game')).toEqual(NOTHING)
})

it('rechecks the end time after waiting and leaves newly retired rooms for the next sweep', async () => {
  await endedGame('game')
  await endedGame('other')
  await generateAll()
  await db.exec("UPDATE game_results SET finished_at=1 WHERE room_id='game'")
  const release = await holdLock("SELECT room_id FROM game_contexts WHERE room_id='game' FOR UPDATE")
  const clearing = cleanExpiredSessions(db)
  try {
    await waitForBlocked(1)
    await db.prepare("UPDATE game_results SET finished_at=? WHERE room_id='game'").run(Date.now())
    await db.exec("UPDATE game_contexts SET replay_status='expired' WHERE room_id='other'")
  } finally { await release(); await clearing }
  expect(await db.prepare("SELECT replay_status FROM game_contexts WHERE room_id='game'").get()).toEqual({ replay_status: 'available' })
  expect(await packageRows('game')).toEqual(PUBLISHED)
  expect(await packageRows('other')).toEqual(PUBLISHED)
  await cleanExpiredSessions(db)
  expect(await packageRows('other')).toEqual(NOTHING)
})
