import type { PostgresDatabase } from '../database/postgres'

/** ADR 0053: a Game Replay Archive stays public for seven days after its game ends. */
export const REPLAY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
/** Contexts marked per sweep; a backlog drains over successive hourly sweeps. */
export const REPLAY_RETENTION_BATCH = 100

/** All multi-room Replay writers acquire these locks before writing any room's children. */
export const LOCK_REPLAY_CONTEXTS_IN_ORDER = 'ORDER BY context.room_id FOR NO KEY UPDATE OF context'

export const replayRetentionCutoff = (now: number): number => now - REPLAY_RETENTION_MS

/** Rooms whose Replay is public and ended at or after @cutoff, even before the next sweep marks older ones. */
export const WITHIN_REPLAY_RETENTION = `
  SELECT context.room_id
  FROM game_contexts AS context
  JOIN game_replays AS replay ON replay.room_id = context.room_id
  LEFT JOIN game_results AS result ON result.room_id = context.room_id
  LEFT JOIN game_terminations AS ending ON ending.room_id = context.room_id
  WHERE context.replay_status = 'available'
    AND COALESCE(result.finished_at, ending.ended_at, replay.completed_at) >= @cutoff`

const PAST_REPLAY_RETENTION = `
  SELECT context.room_id FROM game_contexts AS context
  LEFT JOIN game_results AS result ON result.room_id = context.room_id
  LEFT JOIN game_terminations AS ending ON ending.room_id = context.room_id
  LEFT JOIN game_replays AS replay ON replay.room_id = context.room_id
  WHERE context.replay_status = 'available' AND context.lifecycle IN ('completed', 'terminated')
    AND COALESCE(result.finished_at, ending.ended_at, replay.completed_at) < @cutoff`

/** Returns the locked, retired rooms whose payload the caller may clean in this transaction. */
export async function expireReplayArchives(db: PostgresDatabase, now: number): Promise<string[]> {
  db.assertInTransaction()
  const cutoff = replayRetentionCutoff(now)
  const locked = await db.prepare(`
    SELECT context.room_id, context.lifecycle, context.replay_status FROM game_contexts AS context
    WHERE context.room_id IN (
      (${PAST_REPLAY_RETENTION} ORDER BY context.room_id LIMIT @limit)
      UNION ALL
      SELECT old.room_id FROM game_contexts AS old
      WHERE (old.lifecycle = 'expired' OR old.replay_status = 'expired')
        AND (EXISTS (SELECT 1 FROM game_replays r WHERE r.room_id = old.room_id)
          OR (old.lifecycle = 'expired' AND EXISTS (
            SELECT 1 FROM game_context_participants p WHERE p.room_id = old.room_id)))
    )
    ${LOCK_REPLAY_CONTEXTS_IN_ORDER}
  `).all<{ room_id: string; lifecycle: string; replay_status: string | null }>({ cutoff, limit: REPLAY_RETENTION_BATCH })

  const retired = locked.filter(row => row.lifecycle === 'expired' || row.replay_status === 'expired').map(row => row.room_id)
  const candidates = locked.filter(row => row.replay_status === 'available').map(row => row.room_id)
  if (candidates.length === 0) return retired
  // Recheck the end time on a fresh snapshot after waiting for a concurrent writer.
  const marked = await db.prepare(`
    UPDATE game_contexts SET replay_status = 'expired', updated_at = @now
    WHERE room_id IN (${PAST_REPLAY_RETENTION} AND context.room_id = ANY(@candidates::text[])
      ORDER BY context.room_id LIMIT @limit)
    RETURNING room_id
  `).all<{ room_id: string }>({ candidates, cutoff, now, limit: REPLAY_RETENTION_BATCH })
  return [...retired, ...marked.map(row => row.room_id)]
}
