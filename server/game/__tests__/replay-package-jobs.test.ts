import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDatabase } from '../../__tests__/_helpers/postgres'
import type { PostgresDatabase } from '../../database/postgres'
import { createCollector } from '../../observability/collector'
import { operationsMetrics } from '../../observability/metrics'
import { encodeReplayFrame, type JsonValue } from '../replay-codec'
import { claimReplayPackageJob, queueMissingReplayPackages } from '../replay-package/job-store'
import { ReplayPackageScheduler, type ReplayPackageSchedulerOptions } from '../replay-package/scheduler'

const MINUTE = 60_000
let db: PostgresDatabase
beforeEach(async () => {
  db = await createTestDatabase()
  operationsMetrics.registry.resetMetrics()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  await db.close()
})

async function archive(roomId: string, frames: JsonValue[] = [{ players: [] }]) {
  await db.prepare("INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, 'completed', 'available', 1, 1)").run(roomId)
  await db.prepare(`INSERT INTO game_replays (room_id, schema_version, viewer_build_id, game_build_id, status, latest_step_no, custom_cards_json, created_at, completed_at, package_version)
    VALUES (?, 1, 'viewer', 'game', 'completed', ?, '[]', 1, ?, 1)`).run(roomId, frames.length - 1, Date.now())
  for (const [stepNo, frame] of frames.entries()) {
    const { payloadKind, payloadGzip, frameHash, checkpointStepNo } = encodeReplayFrame({
      frame, previousFrame: frames[stepNo - 1] ?? null, stepNo, previousCheckpointStepNo: 0,
    })
    await db.prepare("INSERT INTO game_replay_steps VALUES (?, ?, ?, ?, 0, 'action', '{}', ?, ?, ?, 1)")
      .run(roomId, stepNo, stepNo, checkpointStepNo, payloadKind, payloadGzip, frameHash)
  }
  await queueMissingReplayPackages(db)
}

type Job = { status: string; attempts: number; claim_id: string | null; available_at: number; heartbeat_at: number; started_at: number; last_error: string | null }
const jobOf = (roomId: string) => db.prepare('SELECT * FROM replay_package_jobs WHERE room_id = ?').get<Job>(roomId)
const scheduler = (options?: ReplayPackageSchedulerOptions) => new ReplayPackageScheduler(db, 'test', options)
const breakGeneration = (roomId: string) => db.prepare('UPDATE replay_package_jobs SET package_version = 99 WHERE room_id = ?').run(roomId)
const makeDue = () => db.exec('UPDATE replay_package_jobs SET available_at = 0')
const metric = async (name: string, labels: object = {}) => (await operationsMetrics.registry.getMetricsAsJSON())
  .flatMap(({ values }) => values as Array<{ metricName?: string; labels: object; value: number }>)
  .find((value) => (value.metricName ?? '') === name && Object.entries(labels).every(([key, want]) => (value.labels as Record<string, unknown>)[key] === want))?.value
const failures = async (outcome: string) => (await operationsMetrics.replayPackageFailures.get()).values
  .find(({ labels }) => labels.outcome === outcome)?.value ?? 0

/** Blocks archive reads, so an attempt stays in progress, until the returned function is called. */
async function blockArchive() {
  let unblock!: () => void
  const released = new Promise<void>((resolve) => { unblock = resolve })
  let locked!: () => void
  const ready = new Promise<void>((resolve) => { locked = resolve })
  const held = db.transaction(async () => {
    await db.exec('LOCK TABLE game_replay_steps IN ACCESS EXCLUSIVE MODE')
    locked()
    await released
  })()
  await ready
  return async () => { unblock(); await held }
}

/** The generation process this test file started. */
const generationProcess = () => vi.waitFor(() => {
  const pids = execFileSync('pgrep', ['-P', String(process.pid), '-f', 'package-process'], { encoding: 'utf8' }).trim().split('\n')
  expect(pids).toHaveLength(1)
  return Number(pids[0])
}, 10_000)
const alive = (pid: number): boolean => {
  try { return process.kill(pid, 0) } catch { return false }
}
/** Its start writes this after installing its signal handlers. */
const started = (pid: number) => vi.waitFor(() => {
  expect(readFileSync(`/proc/${pid}/oom_score_adj`, 'utf8').trim()).toBe('1000')
}, 10_000)

it('retries after 1, 5 and 15 minutes, then makes the Replay unavailable', async () => {
  await archive('game')
  await archive('other')
  await breakGeneration('game')
  for (const [index, minutes] of [1, 5, 15].entries()) {
    const before = Date.now()
    await scheduler().runDue()
    const job = (await jobOf('game'))!
    expect(job).toMatchObject({ status: 'queued', attempts: index + 1, claim_id: null, last_error: expect.stringContaining('99') })
    expect(job.available_at - before).toBeGreaterThanOrEqual(minutes * MINUTE)
    expect(job.available_at - Date.now()).toBeLessThanOrEqual(minutes * MINUTE)
    // Not due yet, also for a restarted instance.
    await scheduler().runDue()
    expect((await jobOf('game'))!.attempts).toBe(index + 1)
    await makeDue()
  }
  await scheduler().runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'failed', attempts: 4, claim_id: null })
  await makeDue()
  await scheduler().runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'failed', attempts: 4 })
  // A failing game does not hold back the others.
  expect(await jobOf('other')).toMatchObject({ status: 'ready', attempts: 1 })
  expect(await failures('retry')).toBe(3)
  expect(await failures('final')).toBe(1)
})

it('recovers on a retry and keeps nothing from the failed attempt', async () => {
  await archive('game')
  await breakGeneration('game')
  await scheduler().runDue()
  await db.exec('UPDATE replay_package_jobs SET package_version = 1')
  await makeDue()
  await scheduler().runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'ready', attempts: 2, last_error: null })
})

it('gives two instances one running job in total', async () => {
  await archive('one')
  await archive('two')
  const claims = await Promise.all([claimReplayPackageJob(db, 'a'), claimReplayPackageJob(db, 'b'), claimReplayPackageJob(db, 'c')])
  expect(claims.filter(Boolean)).toHaveLength(1)
  expect(await claimReplayPackageJob(db, 'b')).toBeNull()

  await db.exec("UPDATE replay_package_jobs SET status = 'queued', claim_id = NULL, attempts = 0")
  const [a, b] = [scheduler(), scheduler()]
  await Promise.all([a.runDue(), b.runDue()])
  // An instance that found the other one busy continues on its next tick.
  await a.runDue()
  expect(await jobOf('one')).toMatchObject({ status: 'ready', attempts: 1 })
  expect(await jobOf('two')).toMatchObject({ status: 'ready', attempts: 1 })
})

it('takes over a job whose owner crashed, and counts that attempt', async () => {
  await archive('game')
  await archive('other')
  await claimReplayPackageJob(db, 'crashed')
  const crashed = (await jobOf('game'))!.status === 'running' ? 'game' : 'other'
  // While the owner may still be alive, nothing else starts.
  await scheduler().runDue()
  expect((await db.prepare("SELECT room_id FROM replay_package_jobs WHERE status = 'running'").all()))
    .toEqual([{ room_id: crashed }])
  expect(await jobOf(crashed === 'game' ? 'other' : 'game')).toMatchObject({ status: 'queued' })

  await db.exec('UPDATE replay_package_jobs SET heartbeat_at = heartbeat_at - 120000')
  await scheduler().runDue()
  expect(await jobOf(crashed === 'game' ? 'other' : 'game')).toMatchObject({ status: 'ready' })
  expect(await jobOf(crashed)).toMatchObject({ status: 'queued', attempts: 1, claim_id: null })
  expect(await failures('retry')).toBe(1)
  await makeDue()
  await scheduler().runDue()
  expect(await jobOf(crashed)).toMatchObject({ status: 'ready', attempts: 2 })
})

it('stops taking over a job that crashed its owner four times', async () => {
  await archive('game')
  for (let crash = 0; crash < 4; crash++) {
    expect(await claimReplayPackageJob(db, 'crashed')).not.toBeNull()
    await db.exec('UPDATE replay_package_jobs SET heartbeat_at = 0')
    await scheduler().runDue()
    await makeDue()
  }
  expect(await jobOf('game')).toMatchObject({ status: 'failed', attempts: 4 })
  expect(await failures('final')).toBe(1)
})

it('counts the process running out of memory as a failure', { timeout: 60_000 }, async () => {
  await archive('game', [{ players: [], big: Array.from({ length: 1_500_000 }, (_, n) => n) }])
  await scheduler({ memoryLimits: { heapMb: 24, rssMb: 1000 } }).runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 1, last_error: expect.stringContaining('memory') })
})

it('counts memory outside the V8 heap as a failure too', { timeout: 60_000 }, async () => {
  await archive('game')
  await scheduler({ memoryLimits: { heapMb: 192, rssMb: 1 } }).runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 1, last_error: expect.stringContaining('memory') })
})

it.each(['SIGKILL', 'SIGSEGV'] as const)('counts a generation process that dies of %s as a failure', async (signal) => {
  await archive('game')
  const unblock = await blockArchive()
  const run = scheduler().runDue()
  process.kill(await generationProcess(), signal)
  await unblock()
  await run
  expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 1, last_error: expect.stringContaining(signal) })
  await makeDue()
  await scheduler().runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'ready', attempts: 2 })
})

it.skipIf(process.platform !== 'linux').each(['SIGINT', 'SIGTERM'] as const)('leaves %s of the process group to the app', async (signal) => {
  await archive('game')
  const unblock = await blockArchive()
  const run = scheduler().runDue()
  const pid = await generationProcess()
  await started(pid)
  process.kill(pid, signal)
  await unblock()
  await run
  expect(await jobOf('game')).toMatchObject({ status: 'ready', attempts: 1 })
})

describe('a generation process that hangs', () => {
  const hang = async (options?: ReplayPackageSchedulerOptions) => {
    await archive('game')
    const unblock = await blockArchive()
    const running = scheduler(options)
    const run = running.runDue()
    const pid = await generationProcess()
    process.kill(pid, 'SIGSTOP')
    await unblock()
    return { running, run, pid }
  }
  it('is killed on shutdown and uses no attempt', async () => {
    const { running, run, pid } = await hang()
    running.stop()
    await run
    expect(alive(pid)).toBe(false)
    expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 0, claim_id: null })
  })
  it('is killed after the time limit and counts as a failure', async () => {
    const { run, pid } = await hang({ attemptTimeoutMs: 1_000 })
    await run
    expect(alive(pid)).toBe(false)
    expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 1, last_error: expect.stringContaining('too long') })
  })
  it('is killed when the Replay is removed', async () => {
    const { run, pid } = await hang({ heartbeatMs: 20 })
    // Expiry deletes the job row.
    await db.exec("UPDATE game_contexts SET replay_status = 'expired'; DELETE FROM replay_package_jobs; DELETE FROM game_replay_steps; DELETE FROM game_replays")
    await run
    expect(alive(pid)).toBe(false)
    for (const table of ['replay_packages', 'replay_package_segments']) expect(await db.prepare(`SELECT 1 FROM ${table}`).get()).toBeUndefined()
    expect(await failures('retry')).toBe(0)
  })
})

it('stays the owner of a long attempt, and lets go when another instance took over', async () => {
  await archive('game')
  const unblock = await blockArchive()
  const run = scheduler({ heartbeatMs: 20 }).runDue()
  await vi.waitFor(async () => {
    const job = (await jobOf('game'))!
    expect(job.status).toBe('running')
    expect(job.heartbeat_at).toBeGreaterThan(job.started_at)
  })
  await db.exec("UPDATE replay_package_jobs SET claim_id = 'other', claimed_by = 'other', attempts = 2")
  await new Promise((done) => setTimeout(done, 100))
  await unblock()
  await run
  expect(await jobOf('game')).toMatchObject({ status: 'running', attempts: 2, claim_id: 'other' })
  expect(await db.prepare('SELECT 1 FROM replay_packages').get()).toBeUndefined()
  expect(await failures('retry')).toBe(0)
})

it('stops at once on shutdown, uses no attempt, and the next instance continues', async () => {
  await archive('game')
  const unblock = await blockArchive()
  const stopped = scheduler()
  const run = stopped.runDue()
  await vi.waitFor(async () => { expect((await jobOf('game'))!.status).toBe('running') })
  stopped.stop()
  // The archive read is still blocked here.
  await run
  expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 0, claim_id: null })
  await unblock()
  expect(await failures('retry')).toBe(0)
  await scheduler().runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'ready', attempts: 1 })
})

it('stops an attempt that takes too long, counts it as a failure, and stores nothing afterwards', async () => {
  await archive('game')
  for (const [index, status] of ['queued', 'queued', 'queued', 'failed'].entries()) {
    const unblock = await blockArchive()
    const run = scheduler({ attemptTimeoutMs: 50 }).runDue()
    try {
      // The archive read is still blocked here.
      await vi.waitFor(async () => {
        expect(await jobOf('game')).toMatchObject({ status, attempts: index + 1, last_error: expect.stringContaining('too long') })
      }, 10_000)
    } finally {
      await unblock()
      await run
    }
    await makeDue()
  }
  expect(await db.prepare('SELECT 1 FROM replay_packages').get()).toBeUndefined()
  expect(await db.prepare('SELECT 1 FROM replay_package_segments').get()).toBeUndefined()
  expect(await failures('retry')).toBe(3)
  expect(await failures('final')).toBe(1)
  await archive('other')
  await scheduler().runDue()
  expect(await jobOf('other')).toMatchObject({ status: 'ready' })
}, 30_000)

it('does not let a removed Replay occupy the queue', async () => {
  await archive('gone')
  await db.exec("UPDATE game_contexts SET replay_status = 'expired'")
  await archive('game')
  await scheduler().runDue()
  expect(await jobOf('gone')).toMatchObject({ status: 'queued', attempts: 0 })
  expect(await jobOf('game')).toMatchObject({ status: 'ready' })
})

it('frees the queue when a Replay is removed during its attempt', async () => {
  await archive('gone')
  const unblock = await blockArchive()
  const run = scheduler().runDue()
  await vi.waitFor(async () => { expect((await jobOf('gone'))!.status).toBe('running') })
  await db.exec("UPDATE game_contexts SET replay_status = 'expired'")
  await unblock()
  await run
  await archive('game')
  await scheduler().runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'ready' })
  expect(await failures('retry')).toBe(0)
})

it('records queue time and generation time', async () => {
  await archive('game')
  await db.exec(`UPDATE replay_package_jobs SET available_at = available_at - ${20 * MINUTE}`)
  await scheduler().runDue()
  expect(await metric('agricola_replay_package_queue_seconds_sum')).toBeGreaterThanOrEqual(20 * 60)
  expect(await metric('agricola_replay_package_queue_seconds_sum')).toBeLessThan(21 * 60)
  expect(await metric('agricola_replay_package_generation_seconds_count', { outcome: 'ready' })).toBe(1)
  await archive('bad')
  await breakGeneration('bad')
  await scheduler().runDue()
  expect(await metric('agricola_replay_package_generation_seconds_count', { outcome: 'failed' })).toBe(1)
})

it('reports unavailable Replays and the longest wait, without Replays that are gone', async () => {
  const gauge = async (kind: string) => {
    await createCollector(db, 'ingress')()
    return (await operationsMetrics.data.get()).values.find(({ labels }) => labels.kind === kind)?.value
  }
  expect(await gauge('replay_packages_failed')).toBe(0)
  expect(await gauge('replay_packages_oldest_wait_seconds')).toBe(0)
  for (const roomId of ['failed', 'waiting', 'retrying', 'gone-failed', 'gone-waiting']) await archive(roomId)
  const now = Date.now()
  await db.exec(`
    UPDATE replay_package_jobs SET status = 'failed' WHERE room_id LIKE '%failed';
    UPDATE replay_package_jobs SET available_at = ${now - 16 * MINUTE} WHERE room_id = 'waiting';
    UPDATE replay_package_jobs SET queued_at = ${now - 60 * MINUTE}, available_at = ${now + 5 * MINUTE} WHERE room_id = 'retrying';
    UPDATE replay_package_jobs SET available_at = 0 WHERE room_id = 'gone-waiting';
    UPDATE game_contexts SET replay_status = 'expired' WHERE room_id LIKE 'gone%'`)
  expect(await gauge('replay_packages_failed')).toBe(1)
  expect(await gauge('replay_packages_oldest_wait_seconds')).toBeGreaterThanOrEqual(16 * 60)
  expect(await gauge('replay_packages_oldest_wait_seconds')).toBeLessThan(17 * 60)
})
