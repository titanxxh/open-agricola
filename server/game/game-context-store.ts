import type { TeamResultArchive } from '../../shared/contract/team'
import { spectatorRoute } from './room-spectators'
import { prereleaseArchiveReadState } from './prerelease-archive-retention'
import type { PostgresDatabase as Database } from '../database/postgres'
import { isDevRoom } from './room.ts'
import { RoomRetentionStore } from './room-retention-store'
import { persistedRoomAccessError } from './room-access'
import { GameCreationStore } from './game-creation-store'
import type { SoloCreationConfigurationResponse } from '../../shared/contract/game-creation'
import { resolveSoloWorkshopSources } from './workshop-room-cards'
import type { GameTermination } from '../../shared/contract/protocol/game-termination'
import type {
  CompletedGameContextDescriptor,
  GameContextLifecycle,
  GameContextResponse,
  RemovedGameContextDescriptor,
} from '../../shared/contract/protocol/game-context.ts'

type StoreDatabase = Pick<Database, 'prepare' | 'transaction'>

type ContextRow = {
  room_id: string
  lifecycle: GameContextLifecycle
  phase: 'waiting' | 'playing' | null
  replay_status: 'available' | 'legacy_no_replay' | 'expired' | null
  expires_at: number | null
  removal_reason: string | null
}

type ActiveRow = {
  version: number
  latest_step_no: number | null
  player_index: number | null
}

type ResultRow = {
  started_at: number
  finished_at: number
  rounds_played: number
  player_count: number
  enable_community_deck: number
  enable_parent_cards: number
  enable_through_the_seasons: number
  enable_farmers_of_the_moor: number
  enable_moor_balance_rules: number
  enable_irrigation: number
  enable_snake_opening: number
  card_edition: 'classic' | null
  classic_deck_ids: unknown
  team_mode: TeamResultArchive['mode'] | null
  team_scoring: TeamResultArchive['scoring'] | null
  team_scores: TeamResultArchive['scores'] | null
}

type ResultPlayerRow = {
  player_index: number
  display_name: string
  name_is_default: number
  score: number
  team_index: number | null
}

type ReplayRow = {
  schema_version: number
  viewer_build_id: string
  package_version: number | null
  latest_step_no: number
  missing_prefix: number
  first_step_no: number
}

const packageVersion = (replay: ReplayRow): { packageVersion?: number } =>
  replay.package_version === null ? {} : { packageVersion: replay.package_version }

const removedReason = (
  value: string | null,
): RemovedGameContextDescriptor['reason'] =>
  value === 'moderation' || value === 'legal' ? value : 'removed'

const archiveReadUnavailable = (roomId: string, state: Awaited<ReturnType<typeof prereleaseArchiveReadState>>): GameContextResponse | null => {
  if (state?.lifecycle === 'removed') return { ok:true, roomId, lifecycle:'removed', reason:removedReason(state.removalReason) }
  if (state?.expired || state?.lifecycle === 'expired') return { ok:true, roomId, lifecycle:'expired' }
  return null
}

export class GameContextStore {
  private readonly db: StoreDatabase

  async readCreationConfiguration(roomId: string, userId?: string): Promise<SoloCreationConfigurationResponse> {
    const source = await new GameCreationStore(this.db, this.now).completedSource(roomId, userId)
    if (!source.ok) return source
    const resolved = resolveSoloWorkshopSources(source.record.configuration)
    const current = await prereleaseArchiveReadState(this.db, roomId, this.now)
    if (process.env.RELEASE_CHANNEL === 'prerelease' && (!current || current.lifecycle !== 'completed' || current.expired)) {
      return { ok: false, code: 'source_removed', message: 'This game context is unavailable' }
    }
    return { ok: true, configuration: source.record.configuration, issues: resolved.issues }
  }
  private readonly now: () => number

  constructor(
    db: StoreDatabase,
    now: () => number = Date.now,
  ) {
    this.db = db
    this.now = now
  }

  private async loadContext(roomId: string): Promise<Awaited<ContextRow | null>> {
    return ((await this.db.prepare(`
      SELECT room_id, lifecycle, phase, replay_status, expires_at, removal_reason
      FROM game_contexts
      WHERE room_id = ?
    `).get(roomId)) as ContextRow | undefined) ?? null
  }

  async expireIfDue(roomId: string, now: number): Promise<boolean> {
    return this.db.transaction(async () => {
      await this.db.prepare('SELECT room_id FROM room_ownership WHERE room_id=? FOR UPDATE').get(roomId)
      const context = await this.db.prepare('SELECT lifecycle, expires_at FROM game_contexts WHERE room_id = ? FOR UPDATE').get<{ lifecycle: string; expires_at: number | null }>(roomId)
      if (!context || context.lifecycle !== 'active') return false
      if (await this.hasLiveWork(roomId, now)) return false
      const exists = await this.db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(roomId)
      if (exists && (context.expires_at === null || context.expires_at > now)) return false
      await this.db.prepare("UPDATE room_ownership SET status='retired', lease_until=0 WHERE room_id=?").run(roomId)
      ;(await this.db.prepare('DELETE FROM rooms WHERE id = ?').run(roomId))
      ;(await this.db.prepare(`
        UPDATE game_contexts
        SET lifecycle = 'expired',
            phase = NULL,
            expires_at = ?,
            updated_at = ?
        WHERE room_id = ? AND lifecycle = 'active'
      `).run(now, now, roomId))
      return true
    })()
  }

  private async hasLiveWork(roomId: string, now: number): Promise<boolean> {
    return !!await this.db.prepare(`SELECT 1 FROM room_ownership o JOIN app_instances i USING(instance_id)
      WHERE o.room_id=? AND o.status!='retired' AND o.lease_until>? AND i.lease_until>? AND i.status IN ('starting','ready')
        AND (o.admission_until>? OR EXISTS(SELECT 1 FROM room_presence p WHERE p.room_id=o.room_id AND p.epoch=o.epoch AND p.connected_count>0)
          OR EXISTS(SELECT 1 FROM command_requests r WHERE (r.target_room_id=o.room_id OR r.result_room_id=o.room_id) AND r.outcome_json IS NULL))`)
      .get(roomId, now, now, now)
  }

  async expireInactiveRooms(instanceId: string, loadedIds: readonly string[]): Promise<void> {
    const now = this.now()
    const candidates = await this.db.prepare(`SELECT c.room_id,r.status FROM game_contexts c JOIN rooms r ON r.id=c.room_id
      LEFT JOIN room_ownership o ON o.room_id=r.id LEFT JOIN app_instances i USING(instance_id)
      WHERE c.lifecycle='active' AND r.status IN ('waiting','playing') AND (c.expires_at IS NULL OR c.expires_at<=?)
        AND NOT coalesce(o.development,false) AND NOT EXISTS(SELECT 1 FROM development_room_slots s WHERE s.room_id=r.id)
        AND r.id NOT IN (SELECT value FROM json_array_elements_text(?::json) AS item(value))
        AND (o.room_id IS NULL OR o.instance_id=? OR o.lease_until<=? OR i.lease_until<=? OR i.status NOT IN ('starting','ready'))`)
      .all<{ room_id: string; status: 'waiting' | 'playing' }>(now, JSON.stringify(loadedIds), instanceId, now, now)
    for (const candidate of candidates) {
      const due = await this.db.transaction(async () => {
        const owner = await this.db.prepare('SELECT admission_until,lease_until FROM room_ownership WHERE room_id=? FOR UPDATE')
          .get<{ admission_until: number; lease_until: number }>(candidate.room_id)
        if (owner && owner.lease_until > now && owner.admission_until > now) return
        if (await this.hasLiveWork(candidate.room_id, now)) return
        const context = await this.db.prepare('SELECT lifecycle,expires_at FROM game_contexts WHERE room_id=? FOR UPDATE')
          .get<{ lifecycle: string; expires_at: number | null }>(candidate.room_id)
        if (!context || context.lifecycle !== 'active') return
        if (context.expires_at === null) {
          await this.ensureActiveExpiry(candidate.room_id, candidate.status, now)
        } else return context.expires_at <= now
        return false
      })()
      if (due) await this.expireIfDue(candidate.room_id, now)
    }
  }

  private async currentContext(roomId: string): Promise<Awaited<ContextRow | null>> {
    const context = (await this.loadContext(roomId))
    if (!context || context.lifecycle !== 'active') return context
    const now = this.now()
    const roomExists = (await this.db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(roomId))
    if (!roomExists || (context.expires_at !== null && context.expires_at <= now)) {
      ;(await this.expireIfDue(roomId, now))
      return (await this.loadContext(roomId))
    }
    return context
  }

  async lifecycle(roomId: string): Promise<Awaited<GameContextLifecycle | null>> {
    return (await this.currentContext(roomId))?.lifecycle ?? null
  }

  async activeExpiresAt(roomId: string): Promise<Awaited<number | null>> {
    const context = (await this.currentContext(roomId))
    return context?.lifecycle === 'active' ? context.expires_at : null
  }

  async readActiveRetention(roomId: string): Promise<
    { kind: 'active'; expiresAt: number | null } | { kind: 'inactive' }
  > {
    const context = await this.loadContext(roomId)
    return context?.lifecycle === 'active'
      ? { kind: 'active', expiresAt: context.expires_at }
      : { kind: 'inactive' }
  }

  async ensureActiveExpiry(roomId: string, status: 'waiting' | 'playing', disconnectedAt: number): Promise<number | null> {
    return this.db.transaction(async () => {
      const context = await this.db.prepare('SELECT lifecycle,expires_at FROM game_contexts WHERE room_id=? FOR UPDATE')
        .get<{ lifecycle: GameContextLifecycle; expires_at: number | null }>(roomId)
      if (!context || context.lifecycle !== 'active' || isDevRoom(roomId)) return null
      if (context.expires_at !== null) return context.expires_at
      const policy = await new RoomRetentionStore(this.db).read()
      const days = status === 'playing' ? policy.playingDays : policy.waitingDays
      const row = await this.db.prepare(`UPDATE game_contexts
        SET expires_at=COALESCE(expires_at,?),updated_at=? WHERE room_id=? AND lifecycle='active'
        RETURNING expires_at`).get<{ expires_at: number }>(disconnectedAt + days * 24 * 60 * 60 * 1000, this.now(), roomId)
      return row?.expires_at ?? null
    })()
  }

  async setActiveExpiry(roomId: string, expiresAt: number): Promise<Awaited<void>> {
    ;(await this.db.prepare(`
      UPDATE game_contexts
      SET expires_at = ?, updated_at = ?
      WHERE room_id = ? AND lifecycle = 'active'
    `).run(isDevRoom(roomId) ? null : expiresAt, this.now(), roomId))
  }

  async clearActiveExpiry(roomId: string): Promise<Awaited<void>> {
    ;(await this.db.prepare(`
      UPDATE game_contexts
      SET expires_at = NULL, updated_at = ?
      WHERE room_id = ? AND lifecycle = 'active'
    `).run(this.now(), roomId))
  }

  async resolve(roomId: string, userId?: string, intent: 'join' | 'resume' = 'resume'): Promise<Awaited<GameContextResponse>> {
    const initial = archiveReadUnavailable(roomId, await prereleaseArchiveReadState(this.db, roomId, this.now))
    if (initial) return initial
    const response = await this.resolveAvailable(roomId, userId, intent)
    if (process.env.RELEASE_CHANNEL !== 'prerelease') return response
    const current = await prereleaseArchiveReadState(this.db, roomId, this.now)
    if (!current) return { ok:false, code:'unknown_context', message:'Game context not found' }
    const unavailable = archiveReadUnavailable(roomId, current)
    if (unavailable) return unavailable
    return response.ok && response.lifecycle !== current.lifecycle ? this.resolve(roomId, userId, intent) : response
  }

  private async resolveAvailable(roomId: string, userId?: string, intent: 'join' | 'resume' = 'resume'): Promise<Awaited<GameContextResponse>> {
    const context = (await this.currentContext(roomId))
    if (!context) {
      return {
        ok: false,
        code: 'unknown_context',
        message: 'Game context not found',
      }
    }

    if (context.lifecycle === 'expired') {
      return { ok: true, roomId, lifecycle: 'expired' }
    }
    if (context.lifecycle === 'removed') {
      return {
        ok: true,
        roomId,
        lifecycle: 'removed',
        reason: removedReason(context.removal_reason),
      }
    }
    if (context.lifecycle === 'terminated') {
      const ending = await this.db.prepare(`SELECT reason, intent, proposer_index, started_at, ended_at, round
        FROM game_terminations WHERE room_id=?`).get<{
          reason: GameTermination['reason']; intent: GameTermination['intent']; proposer_index: number;
          started_at: number; ended_at: number; round: number
        }>(roomId)
      const players = await this.db.prepare(`SELECT player_index, display_name, name_is_default, agreed_at
        FROM game_termination_players WHERE room_id=? ORDER BY player_index`)
        .all<{ player_index: number; display_name: string; name_is_default: number; agreed_at: number }>(roomId)
      const unavailable = { ok: false, code: 'replay_segment_unavailable', lifecycle: 'terminated', message: 'Terminated game archive is unavailable' } as const
      if (!ending) return unavailable
      const termination = { reason: ending.reason, intent: ending.intent, proposerIndex: ending.proposer_index,
        startedAt: ending.started_at, endedAt: ending.ended_at, round: ending.round,
        players: players.map(player => ({ playerIndex: player.player_index, displayName: player.display_name,
          ...(player.name_is_default ? { nameIsDefault: true } : {}), agreedAt: player.agreed_at })) }
      if (context.replay_status === 'expired') return { ok: true, roomId, lifecycle: 'terminated', replayStatus: 'expired', termination }
      const replay = await this.db.prepare(`SELECT r.schema_version, r.viewer_build_id, r.package_version, r.latest_step_no, r.missing_prefix,
        MIN(s.step_no) AS first_step_no FROM game_replays r JOIN game_replay_steps s USING(room_id)
        WHERE r.room_id=? GROUP BY r.room_id`).get<ReplayRow>(roomId)
      if (!replay) return unavailable
      return {
        ok: true, roomId, lifecycle: 'terminated', replayStatus: 'available', termination,
        replay: { firstStepNo: replay.first_step_no, lastStepNo: replay.latest_step_no,
          missingPrefix: replay.missing_prefix === 1, schemaVersion: replay.schema_version, viewerBuildId: replay.viewer_build_id, ...packageVersion(replay) },
      }
    }
    if (context.lifecycle === 'active') {
      const accessError = await persistedRoomAccessError(this.db, roomId, userId)
      if (accessError) return accessError
      if (!userId) {
        return {
          ok: false,
          code: 'login_required',
          lifecycle: 'active',
          message: 'Login required',
        }
      }
      const active = (await this.db.prepare(`
        SELECT rooms.version,
               game_replays.latest_step_no,
               room_players.player_index
        FROM rooms
        LEFT JOIN room_players
          ON room_players.room_id = rooms.id
         AND room_players.user_id = ?
        LEFT JOIN game_replays ON game_replays.room_id = rooms.id
        WHERE rooms.id = ? AND room_players.player_index IS NOT NULL
        ORDER BY room_players.player_index LIMIT 1
      `).get(userId, roomId)) as ActiveRow | undefined
      if (!active) {
        const waiting = await this.db.prepare(`SELECT version FROM rooms WHERE id=? AND status='waiting'
          AND EXISTS(SELECT 1 FROM jsonb_array_elements(team_members_json) member WHERE member->>'userId'=?)`)
          .get<{ version: number }>(roomId, userId)
        if (waiting) return { ok: true, roomId, lifecycle: 'active', phase: 'waiting', playerIndex: null,
          roomVersion: waiting.version, stepNo: 0,
          ...(context.expires_at === null ? {} : { expiresAt: context.expires_at }) }
        if (intent === 'join' && await spectatorRoute(this.db, roomId)) {
          const snapshot = await this.db.prepare(`SELECT r.version, g.latest_step_no FROM rooms r
            LEFT JOIN game_replays g ON g.room_id=r.id WHERE r.id=?`)
            .get<{ version: number; latest_step_no: number | null }>(roomId)
          if (snapshot) return { ok: true, roomId, lifecycle: 'active', phase: 'playing', playerIndex: null,
            roomVersion: snapshot.version, stepNo: Math.max(0, snapshot.latest_step_no ?? 0) }
        }
        return {
          ok: false,
          code: 'not_participant',
          lifecycle: 'active',
          message: 'Only original participants can resume this game',
        }
      }
      return {
        ok: true,
        roomId,
        lifecycle: 'active',
        phase: context.phase === 'waiting' ? 'waiting' : 'playing',
        playerIndex: active.player_index,
        roomVersion: active.version,
        stepNo: Math.max(0, active.latest_step_no ?? 0),
        ...(context.expires_at === null ? {} : { expiresAt: context.expires_at }),
      }
    }

    const result = (await this.db.prepare(`
      SELECT started_at, finished_at, rounds_played, player_count,
             enable_community_deck, enable_parent_cards,
             enable_through_the_seasons, enable_farmers_of_the_moor, enable_moor_balance_rules,
             enable_irrigation, enable_snake_opening, card_edition, classic_deck_ids, team_mode, team_scoring, team_scores
      FROM game_results
      WHERE room_id = ?
    `).get(roomId)) as ResultRow | undefined
    if (!result) {
      return {
        ok: false,
        code: 'replay_segment_unavailable',
        lifecycle: 'completed',
        message: 'Completed game summary is unavailable',
      }
    }
    const players = (await this.db.prepare(`
      SELECT player_index, display_name, score, name_is_default, team_index
      FROM game_result_players
      WHERE room_id = ?
      ORDER BY player_index
    `).all(roomId)) as ResultPlayerRow[]
    const descriptor: CompletedGameContextDescriptor = {
      ok: true,
      roomId,
      lifecycle: 'completed',
      replayStatus: context.replay_status === 'available' || context.replay_status === 'expired'
        ? context.replay_status
        : 'legacy_no_replay',
      result: {
        startedAt: result.started_at,
        finishedAt: result.finished_at,
        roundsPlayed: result.rounds_played,
        playerCount: result.player_count,
        enableCommunityDeck: result.enable_community_deck === 1,
        enableParentCards: result.enable_parent_cards === 1,
        enableThroughTheSeasons: result.enable_through_the_seasons === 1,
        enableFarmersOfTheMoor: result.enable_farmers_of_the_moor === 1,
        enableMoorBalanceRules: result.enable_moor_balance_rules === 1,
        ...(result.enable_irrigation === 1 ? { enableIrrigation: true } : {}),
        enableSnakeOpening: result.enable_snake_opening === 1,
        ...(result.card_edition === 'classic' ? {
          cardEdition: 'classic' as const,
          classicDeckIds: Array.isArray(result.classic_deck_ids)
            ? result.classic_deck_ids.filter((deck): deck is string => typeof deck === 'string')
            : [],
        } : {}),
        ...(result.team_mode !== null && result.team_scoring !== null && result.team_scores !== null ? {
          team: { mode: result.team_mode, scoring: result.team_scoring, scores: result.team_scores },
        } : {}),
        players: players.map((player) => ({
          playerIndex: player.player_index,
          displayName: player.display_name,
          ...(player.name_is_default === 1 ? { nameIsDefault: true } : {}),
          score: player.score,
          ...(player.team_index !== null ? { teamIndex: player.team_index } : {}),
        })),
      },
    }
    if (descriptor.replayStatus === 'available') {
      const replay = (await this.db.prepare(`
        SELECT replay.schema_version,
               replay.viewer_build_id,
               replay.package_version,
               replay.latest_step_no,
               replay.missing_prefix,
               MIN(step.step_no) AS first_step_no
        FROM game_replays AS replay
        JOIN game_replay_steps AS step ON step.room_id = replay.room_id
        WHERE replay.room_id = ?
        GROUP BY replay.room_id
      `).get(roomId)) as ReplayRow | undefined
      if (replay) {
        descriptor.replay = {
          firstStepNo: replay.first_step_no,
          lastStepNo: replay.latest_step_no,
          missingPrefix: replay.missing_prefix === 1,
          schemaVersion: replay.schema_version,
          viewerBuildId: replay.viewer_build_id,
          ...packageVersion(replay),
        }
      }
    }
    return descriptor
  }
}
