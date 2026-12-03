import type { PostgresDatabase } from '../../database/postgres.ts'
import { WITHIN_REPLAY_RETENTION, replayRetentionCutoff } from '../replay-retention.ts'

/**
 * Backups keep the jobs but not the packages, so a restored `ready` job has
 * nothing to serve and a `running` one has lost its process. Both start over.
 * Jobs whose Replay is no longer public are dropped instead.
 */
export async function requeueReplayPackagesAfterRestore(db: PostgresDatabase, now = Date.now()): Promise<number> {
  return db.transaction(async () => {
    await db.prepare(`
      DELETE FROM replay_package_jobs WHERE room_id NOT IN (${WITHIN_REPLAY_RETENTION})
    `).run({ cutoff: replayRetentionCutoff(now) })
    const result = await db.prepare(`
      UPDATE replay_package_jobs AS job
      SET status = 'queued', attempts = 0, queued_at = @now, available_at = @now, claim_id = NULL, claimed_by = NULL,
          heartbeat_at = NULL, started_at = NULL, finished_at = NULL, last_error = NULL
      WHERE job.status = 'running' OR (job.status = 'ready'
        AND NOT EXISTS (SELECT 1 FROM replay_packages AS package WHERE package.room_id = job.room_id))
    `).run({ now })
    return result.changes
  })()
}
