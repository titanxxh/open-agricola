import { afterEach, beforeEach, expect, it } from 'vitest'
import { cleanExpiredSessions } from '../db'
import type { PostgresDatabase } from '../database/postgres'
import { GameContextStore } from '../game/game-context-store'
import { ReplayStore } from '../game/replay-store'
import { createTestDatabase } from './_helpers/postgres'
import { migratePostgres } from '../database/migrations'

const DAY = 24 * 60 * 60 * 1000
const HASH = 'a'.repeat(64)
let db: PostgresDatabase

beforeEach(async () => { db = await createTestDatabase() })
afterEach(async () => { await db.close() })

/** One recorded game; a checkpoint starts each segment listed in `checkpoints`. */
async function recordedGame(roomId: string, kind: 'completed' | 'terminated', endedAt: number, steps = 4, checkpoints = [0]) {
  await db.prepare(`INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at)
    VALUES (?, ?, 'available', ?, ?)`).run(roomId, kind, endedAt - DAY, endedAt)
  if (kind === 'completed') {
    await db.prepare(`INSERT INTO game_results (room_id, started_at, finished_at, rounds_played, player_count,
      enable_community_deck, enable_parent_cards, enable_through_the_seasons, enable_farmers_of_the_moor)
      VALUES (?, ?, ?, 14, 1, 0, 0, 0, 0)`).run(roomId, endedAt - DAY, endedAt)
    await db.prepare(`INSERT INTO game_result_players (room_id, player_index, game_player_id, display_name, score)
      VALUES (?, 0, 'p1', 'Alice', 42)`).run(roomId)
  } else {
    await db.prepare(`INSERT INTO game_terminations (room_id, reason, intent, proposer_index, started_at, ended_at, round)
      VALUES (?, 'solo_confirmation', 'end', 0, ?, ?, 3)`).run(roomId, endedAt - DAY, endedAt)
    await db.prepare(`INSERT INTO game_termination_players (room_id, player_index, display_name, agreed_at)
      VALUES (?, 0, 'Alice', ?)`).run(roomId, endedAt)
  }
  await db.prepare('INSERT INTO game_context_participants (room_id, player_index) VALUES (?, 0)').run(roomId)
  await db.prepare(`INSERT INTO game_replays (room_id, schema_version, viewer_build_id, game_build_id, status, latest_step_no, created_at, completed_at)
    VALUES (?, 1, 'viewer', 'game', 'completed', ?, ?, ?)`).run(roomId, steps - 1, endedAt - DAY, endedAt)
  let checkpoint = 0
  for (let step = 0; step < steps; step++) {
    if (checkpoints.includes(step)) checkpoint = step
    await db.prepare(`INSERT INTO game_replay_steps (room_id, step_no, room_version, checkpoint_step_no, player_index,
      command_type, intent_json, payload_kind, payload_gzip, frame_hash, created_at)
      VALUES (?, ?, ?, ?, 0, 'test', '{}', ?, ?, ?, ?)`)
      .run(roomId, step, step + 1, checkpoint, step === checkpoint ? 'checkpoint' : 'delta', Buffer.from('frame'), HASH, endedAt)
  }
}

const replayStatus = async (roomId: string) =>
  (await db.prepare('SELECT replay_status FROM game_contexts WHERE room_id = ?').get<{ replay_status: string }>(roomId))?.replay_status
const stepNumbers = async (roomId: string) =>
  (await db.prepare('SELECT step_no FROM game_replay_steps WHERE room_id = ? ORDER BY step_no').all<{ step_no: number }>(roomId))
    .map(row => Number(row.step_no))
const header = (roomId: string) =>
  db.prepare('SELECT latest_step_no FROM game_replays WHERE room_id = ?').get<{ latest_step_no: number }>(roomId)

it('removes replays seven days after the game ends and keeps the result and termination records', async () => {
  const now = Date.now()
  await recordedGame('old-completed', 'completed', now - 8 * DAY)
  await recordedGame('fresh-completed', 'completed', now - 6 * DAY)
  await recordedGame('old-terminated', 'terminated', now - 8 * DAY)

  await cleanExpiredSessions(db)

  for (const roomId of ['old-completed', 'old-terminated']) {
    expect(await replayStatus(roomId)).toBe('expired')
    expect(await stepNumbers(roomId)).toEqual([])
    expect(await header(roomId)).toBeUndefined()
    expect(await db.prepare('SELECT 1 FROM game_context_participants WHERE room_id = ?').get(roomId)).toBeTruthy()
  }
  expect(await replayStatus('fresh-completed')).toBe('available')
  expect(await stepNumbers('fresh-completed')).toEqual([0, 1, 2, 3])

  const contexts = new GameContextStore(db)
  const completed = await contexts.resolve('old-completed')
  expect(completed).toMatchObject({ ok: true, lifecycle: 'completed', replayStatus: 'expired',
    result: { players: [{ playerIndex: 0, displayName: 'Alice', score: 42 }] } })
  expect(completed).not.toHaveProperty('replay')
  const terminated = await contexts.resolve('old-terminated')
  expect(terminated).toMatchObject({ ok: true, lifecycle: 'terminated', replayStatus: 'expired',
    termination: { reason: 'solo_confirmation', round: 3, players: [{ playerIndex: 0, displayName: 'Alice' }] } })
  expect(terminated).not.toHaveProperty('replay')
  expect(await contexts.resolve('fresh-completed')).toMatchObject({ replayStatus: 'available', replay: { firstStepNo: 0, lastStepNo: 3 } })

  expect(await new ReplayStore(db).manifest('old-completed')).toMatchObject({ ok: false, code: 'replay_segment_unavailable' })
})

it('keeps a Bug Report evidence segment until its deadline, then removes the rest of the archive', async () => {
  const now = Date.now()
  await recordedGame('reported', 'completed', now - 8 * DAY, 6, [0, 3])
  await db.prepare(`INSERT INTO bug_reports (submission_id, room_id, player_index, lifecycle, room_version, step_no, frame_hash,
    evidence_expires_at, submitted_at, created_at, updated_at)
    VALUES ('report', 'reported', 0, 'active', 5, 4, ?, ?, ?, ?, ?)`).run(HASH, now + DAY, now - 9 * DAY, now - 9 * DAY, now - 9 * DAY)

  await cleanExpiredSessions(db)

  expect(await replayStatus('reported')).toBe('expired')
  expect(await stepNumbers('reported')).toEqual([3, 4])
  expect(Number((await header('reported'))?.latest_step_no)).toBe(4)
  expect(await new ReplayStore(db).manifest('reported')).toMatchObject({ ok: false, code: 'replay_segment_unavailable' })

  await db.prepare("UPDATE bug_reports SET evidence_expires_at = ? WHERE submission_id = 'report'").run(now - 1)
  await cleanExpiredSessions(db)

  expect(await stepNumbers('reported')).toEqual([])
  expect(await header('reported')).toBeUndefined()
})

it('marks 100 new archives and also cleans previously retired rooms that still have work', async () => {
  const now = Date.now()
  await db.exec(`
    INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at)
    SELECT 'due-' || lpad(i::text, 3, '0'), 'completed', 'available', 1, 1 FROM generate_series(1,101) i;
    INSERT INTO game_results (room_id, started_at, finished_at, rounds_played, player_count, enable_community_deck,
      enable_parent_cards, enable_through_the_seasons, enable_farmers_of_the_moor)
    SELECT room_id, 1, 2, 14, 1, 0, 0, 0, 0 FROM game_contexts WHERE room_id LIKE 'due-%';
    INSERT INTO game_contexts (room_id, lifecycle, created_at, updated_at) VALUES ('old-unfinished', 'expired', 1, 1);
    INSERT INTO game_context_participants (room_id, player_index) VALUES ('old-unfinished', 0)`)
  await recordedGame('old-archive', 'completed', now - 9 * DAY)
  await db.exec("UPDATE game_contexts SET replay_status = 'expired' WHERE room_id = 'old-archive'")
  await recordedGame('legacy', 'completed', now - 30 * DAY)
  await db.exec("UPDATE game_contexts SET replay_status = 'legacy_no_replay' WHERE room_id = 'legacy'")

  await cleanExpiredSessions(db)
  expect(await db.prepare("SELECT COUNT(*) AS n FROM game_contexts WHERE room_id LIKE 'due-%' AND replay_status='expired'").get())
    .toEqual({ n: 100 })
  expect(await replayStatus('due-101')).toBe('available')
  expect(await header('old-archive')).toBeUndefined()
  expect(await db.prepare("SELECT room_id FROM game_context_participants ORDER BY room_id").all())
    .toEqual([{ room_id: 'legacy' }, { room_id: 'old-archive' }])
  await cleanExpiredSessions(db)
  expect(await replayStatus('due-101')).toBe('expired')
  expect(await replayStatus('legacy')).toBe('legacy_no_replay')
  expect(await header('legacy')).toBeDefined()
})

it('gives earlier completed-game reports a 30-day evidence deadline when the retention migration runs', async () => {
  const now = Date.now()
  await recordedGame('reported-before', 'completed', now - 2 * DAY)
  await db.prepare(`INSERT INTO bug_reports (submission_id, room_id, player_index, lifecycle, room_version, step_no, frame_hash,
    submitted_at, created_at, updated_at) VALUES ('legacy', 'reported-before', 0, 'completed', 3, 2, ?, ?, ?, ?)`)
    .run(HASH, now - DAY, now - DAY, now - DAY)
  await db.prepare('DELETE FROM postgres_schema_migrations WHERE version = 51').run()

  await migratePostgres(db)

  expect(Number((await db.prepare("SELECT evidence_expires_at FROM bug_reports WHERE submission_id = 'legacy'")
    .get<{ evidence_expires_at: number }>())?.evidence_expires_at)).toBe(now - DAY + 30 * DAY)
})
