import { randomUUID } from 'node:crypto'
import type { PostgresDatabase } from '../../database/postgres.ts'
import type { ReplayPackageIndex } from '../../../shared/replay-package/format.ts'
import { WITHIN_REPLAY_RETENTION, replayRetentionCutoff } from '../replay-retention.ts'

export type ReplayPackageJob = { roomId: string; packageVersion: number; claimId: string; waitedMs: number }

/** How a failed attempt ended: another one follows, or the Replay is unavailable. */
export type ReplayPackageFailure = 'retry' | 'final'

export type EncodedReplayPackageSegment = { segmentNo: number; contentHash: string; payloadGzip: Uint8Array }

/** The attempt no longer owns its job, or the Replay was removed or expired. */
export class ReplayPackageClaimLostError extends Error {
  constructor(roomId: string) {
    super(`Replay package attempt no longer owns its job: ${roomId}`)
    this.name = 'ReplayPackageClaimLostError'
  }
}

/** An attempt without a sign of life for this long has lost its instance. */
export const REPLAY_PACKAGE_CLAIM_TIMEOUT_MS = 60_000

/** Waits before the second, third and fourth attempt; a job that fails all four is final. */
const RETRY_DELAYS_MS = [60_000, 300_000, 900_000]
/** A failed attempt; needs @now and @error. */
const FAIL_ATTEMPT = `
  UPDATE replay_package_jobs
  SET status = CASE WHEN attempts > ${RETRY_DELAYS_MS.length} THEN 'failed' ELSE 'queued' END,
      available_at = COALESCE(@now::bigint + (ARRAY[${RETRY_DELAYS_MS.join(', ')}])[attempts], available_at),
      claim_id = NULL, finished_at = @now::bigint, last_error = @error`
const failure = (row: { status: string }): ReplayPackageFailure => row.status === 'failed' ? 'final' : 'retry'

/** Any first key no other lock uses; the second key keeps schemas of one database apart. */
const CLAIM_LOCK = 'SELECT pg_advisory_xact_lock(976, hashtext(current_schema()))'

const QUEUE = `
  INSERT INTO replay_package_jobs (room_id, package_version, status, queued_at, available_at)
  SELECT replay.room_id, replay.package_version, 'queued', @now, @now
  FROM game_replays AS replay`

/** Called in the transaction that completes the Replay. Games without a package version queue nothing. */
export async function queueReplayPackage(
  db: Pick<PostgresDatabase, 'prepare'>,
  roomId: string,
  now = Date.now(),
): Promise<void> {
  await db.prepare(`${QUEUE}
    WHERE replay.room_id = @roomId AND replay.status = 'completed' AND replay.package_version IS NOT NULL
    ON CONFLICT DO NOTHING`).run({ roomId, now })
}

/** Queues public Replays that ended while the previous release was running, unless their retention has passed. */
export async function queueMissingReplayPackages(db: PostgresDatabase, now = Date.now()): Promise<number> {
  const missing = await db.prepare(`
    SELECT replay.room_id
    FROM game_replays AS replay
    WHERE replay.status = 'completed' AND replay.package_version IS NOT NULL
      AND replay.room_id IN (${WITHIN_REPLAY_RETENTION})
      AND NOT EXISTS (SELECT 1 FROM replay_package_jobs AS job WHERE job.room_id = replay.room_id)
  `).all<{ room_id: string }>({ cutoff: replayRetentionCutoff(now) })
  let queued = 0
  // One context at a time: the lock makes a concurrent removal or expiry visible
  // before the job is written, and holding several could deadlock with them.
  for (const { room_id: roomId } of missing) {
    await db.transaction(async () => {
      const available = await db.prepare(`
        SELECT 1 FROM game_contexts WHERE room_id = ? AND replay_status = 'available' FOR SHARE
      `).get(roomId)
      if (!available) return
      queued += (await db.prepare(`${QUEUE}
        WHERE replay.room_id = @roomId ON CONFLICT DO NOTHING`).run({ roomId, now })).changes
    })()
  }
  return queued
}

/** Counts an attempt whose instance died as failed, so a job that kills its instance cannot repeat forever. */
export async function recoverDeadReplayPackageJobs(db: PostgresDatabase, now = Date.now()): Promise<ReplayPackageFailure[]> {
  const rows = await db.prepare(`${FAIL_ATTEMPT}
    WHERE status = 'running' AND heartbeat_at <= @deadBefore
    RETURNING status
  `).all<{ status: string }>({
    now, error: 'The instance stopped responding', deadBefore: now - REPLAY_PACKAGE_CLAIM_TIMEOUT_MS,
  })
  return rows.map(failure)
}

/** Starts the next due job and drops what an earlier attempt stored, unless any instance is running one. */
export async function claimReplayPackageJob(
  db: PostgresDatabase,
  claimedBy: string,
  now = Date.now(),
): Promise<ReplayPackageJob | null> {
  return db.transaction(async () => {
    await db.exec(CLAIM_LOCK)
    const claimId = randomUUID()
    const row = await db.prepare(`
      UPDATE replay_package_jobs
      SET status = 'running', attempts = attempts + 1, claim_id = @claimId, claimed_by = @claimedBy,
          heartbeat_at = @now, started_at = @now, finished_at = NULL
      WHERE room_id = (
        SELECT job.room_id FROM replay_package_jobs AS job
        JOIN game_contexts AS context ON context.room_id = job.room_id
        WHERE job.status = 'queued' AND job.available_at <= @now AND context.replay_status = 'available'
          AND NOT EXISTS (SELECT 1 FROM replay_package_jobs WHERE status = 'running')
        ORDER BY job.available_at, job.queued_at, job.room_id
        LIMIT 1
        FOR UPDATE OF job SKIP LOCKED
      )
      RETURNING room_id, package_version, @now - available_at AS waited_ms
    `).get<{ room_id: string; package_version: number; waited_ms: number }>({ claimId, claimedBy, now })
    if (!row) return null
    await db.prepare('DELETE FROM replay_packages WHERE room_id = ?').run(row.room_id)
    await db.prepare('DELETE FROM replay_package_segments WHERE room_id = ?').run(row.room_id)
    return { roomId: row.room_id, packageVersion: row.package_version, claimId, waitedMs: row.waited_ms }
  })()
}

/**
 * Locks the context before the job, in the order removal and expiry write them,
 * so a removed or expired Replay cannot get package data back.
 */
const assertClaim = async (db: PostgresDatabase, job: ReplayPackageJob, now: number): Promise<void> => {
  const context = await db.prepare(`
    SELECT 1 FROM game_contexts WHERE room_id = ? AND replay_status = 'available' FOR SHARE
  `).get(job.roomId)
  const owned = context && (await db.prepare(`
    UPDATE replay_package_jobs SET heartbeat_at = ? WHERE room_id = ? AND status = 'running' AND claim_id = ?
  `).run(now, job.roomId, job.claimId)).changes === 1
  if (!owned) throw new ReplayPackageClaimLostError(job.roomId)
}

export async function saveReplayPackageSegment(
  db: PostgresDatabase,
  job: ReplayPackageJob,
  segment: EncodedReplayPackageSegment,
): Promise<void> {
  await db.transaction(async () => {
    await assertClaim(db, job, Date.now())
    await db.prepare(`
      INSERT INTO replay_package_segments (room_id, segment_no, content_hash, payload_gzip) VALUES (?, ?, ?, ?)
    `).run(job.roomId, segment.segmentNo, segment.contentHash, Buffer.from(segment.payloadGzip))
  })()
}

export async function publishReplayPackage(
  db: PostgresDatabase,
  job: ReplayPackageJob,
  index: ReplayPackageIndex,
): Promise<void> {
  const now = Date.now()
  await db.transaction(async () => {
    await assertClaim(db, job, now)
    await db.prepare('INSERT INTO replay_packages (room_id, package_version, index_json, created_at) VALUES (?, ?, ?, ?)')
      .run(job.roomId, job.packageVersion, JSON.stringify(index), now)
    await db.prepare(`
      UPDATE replay_package_jobs
      SET status = 'ready', claim_id = NULL, finished_at = ?, last_error = NULL
      WHERE room_id = ?
    `).run(now, job.roomId)
  })()
}

/** Returns false when the attempt no longer owns its job. */
export async function renewReplayPackageClaim(db: PostgresDatabase, job: ReplayPackageJob): Promise<boolean> {
  return (await db.prepare('UPDATE replay_package_jobs SET heartbeat_at = ? WHERE room_id = ? AND claim_id = ?')
    .run(Date.now(), job.roomId, job.claimId)).changes === 1
}

/** Returns null when the attempt no longer owns its job. */
export async function failReplayPackageJob(
  db: PostgresDatabase,
  job: ReplayPackageJob,
  error: string,
): Promise<ReplayPackageFailure | null> {
  const row = await db.prepare(`${FAIL_ATTEMPT}
    WHERE room_id = @roomId AND claim_id = @claimId
    RETURNING status
  `).get<{ status: string }>({ now: Date.now(), error, roomId: job.roomId, claimId: job.claimId })
  return row ? failure(row) : null
}

/** Returns an interrupted attempt to the queue without counting it. */
export async function releaseReplayPackageJob(db: PostgresDatabase, job: ReplayPackageJob): Promise<void> {
  await db.prepare(`
    UPDATE replay_package_jobs
    SET status = 'queued', claim_id = NULL, claimed_by = NULL, attempts = attempts - 1
    WHERE room_id = ? AND claim_id = ?
  `).run(job.roomId, job.claimId)
}
