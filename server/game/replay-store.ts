import { setImmediate as nextTurn } from 'node:timers/promises'
import type { TeamResultArchive } from '../../shared/contract/team'
import type { PostgresDatabase as Database } from '../database/postgres'
import { prereleaseArchiveExpired } from './prerelease-archive-retention'
import type { CustomCardDef } from '../../shared/contract/protocol/game.ts'
import type { GameContextLifecycle } from '../../shared/contract/protocol/game-context.ts'
import type {
  ReplayAnchorResponse,
  ReplayFrameStep,
  ReplayGameState,
  ReplayJsonValue,
  ReplayManifest,
  ReplayManifestResponse,
  ReplayParticipant,
  ReplaySegmentDescriptor,
  ReplaySegmentResponse,
  ReplayStepSummary,
  ReplayUnavailableError,
} from '../../shared/contract/protocol/replay.ts'
import { fillCardInfoboxTexts, fillEventInfoboxText, fillLogInfoboxText } from '../../shared/projections/card-infobox.ts'
import { decodeReplayFrame, type JsonValue } from './replay-codec.ts'

type StoreDatabase = Pick<Database, 'prepare'>

type ReplayHeaderRow = {
  lifecycle: GameContextLifecycle
  replay_status: 'available' | 'legacy_no_replay' | 'expired' | null
  status: 'recording' | 'completed' | null
  schema_version: number | null
  viewer_build_id: string | null
  game_build_id: string | null
  latest_step_no: number | null
  missing_prefix: number | null
  custom_cards_json: string | null
  package_version: number | null
}

type ReplayParticipantRow = {
  player_index: number
  display_name: string
  name_is_default: number
  team_index: number | null
}

type ReplaySegmentRow = {
  checkpoint_step_no: number
  first_step_no: number
  last_step_no: number
}

type ReplayStepRow = {
  step_no: number
  room_version: number
  checkpoint_step_no: number
  player_index: number | null
  command_type: string
  intent_json: string
  payload_kind: 'checkpoint' | 'delta'
  payload_gzip: Buffer
  frame_hash: string
  created_at: number
}

type ReplayAnchorRow = {
  checkpoint_step_no: number
  frame_hash: string
}

type ReplayStepSummaryRow = Omit<ReplayStepRow, 'payload_kind' | 'payload_gzip'>

type AvailableHeader = {
  schemaVersion: number
  viewerBuildId: string
  gameBuildId: string
  latestStepNo: number
  missingPrefix: boolean
  customCards: CustomCardDef[]
}

export const replayError = (
  code: ReplayUnavailableError['code'],
  message: string,
  lifecycle?: GameContextLifecycle,
): ReplayUnavailableError => ({
  ok: false,
  code,
  message,
  ...(lifecycle ? { lifecycle } : {}),
})

export const parseCustomCards = (raw: string): CustomCardDef[] => {
  const value = JSON.parse(raw) as unknown
  if (!Array.isArray(value)) throw new Error('invalid replay custom cards')
  return value as CustomCardDef[]
}

type ReplayReadOptions = {
  signal?: AbortSignal
  /** Refuses games with a public package: their requests must not decode the archive. */
  withoutPackage?: boolean
}

/** The requester went away; nothing should be sent and no further work done. */
export class ReplayReadAbortedError extends Error {
  constructor() {
    super('Replay read aborted')
    this.name = 'ReplayReadAbortedError'
  }
}

const continueRead = (signal: AbortSignal | undefined): void => {
  if (signal?.aborted) throw new ReplayReadAbortedError()
}

export const replayResponseTooLarge = (): ReplayUnavailableError => replayError(
  'replay_segment_unavailable',
  'Replay response exceeds the public size limit',
  'completed',
)

const parseIntent = (raw: string): ReplayJsonValue =>
  JSON.parse(raw) as ReplayJsonValue

const logPlayerNameKeys = ['player', 'playerName', 'fromPlayer', 'toPlayer'] as const

export const projectReplayParticipantNames = (
  frame: ReplayGameState,
  participantNames: ReadonlyMap<number, string>,
): ReplayGameState => {
  const replacements = new Map<string, string>()
  const ambiguousNames = new Set<string>()
  const projectedNames = new Map<string, Set<string>>()
  const namesByPlayerId = new Map<string, string>()
  frame.players.forEach((player, playerIndex) => {
    const name = participantNames.get(playerIndex) ?? player.name
    namesByPlayerId.set(player.id, name)
    const targets = projectedNames.get(player.name) ?? new Set<string>()
    targets.add(name)
    projectedNames.set(player.name, targets)
  })
  projectedNames.forEach((targets, originalName) => {
    if (targets.size === 1) {
      const [name] = targets
      if (name !== originalName) replacements.set(originalName, name!)
    } else if ([...targets].some((name) => name !== originalName)) {
      ambiguousNames.add(originalName)
    }
  })
  const projectZones = (
    zones: ReplayGameState['players'][number]['borrowedPlayedCardAnimalZones'] | undefined,
  ) => zones?.map((zone) => {
    const name = zone.ownerPlayerId
      ? namesByPlayerId.get(zone.ownerPlayerId)
      : undefined
    return name && zone.displayOwnerName !== name
      ? { ...zone, displayOwnerName: name }
      : zone
  })
  const names = Object.fromEntries(namesByPlayerId)
  return {
    ...frame,
    ...(frame.events ? { events: frame.events.map((event) => fillEventInfoboxText(event, names)) } : {}),
    ...(frame.publicEventArchive
      ? {
          publicEventArchive: frame.publicEventArchive.map((packet) => packet.type === 'publicEvents.canceled'
            ? { ...packet, canceledEvents: packet.canceledEvents.map((event) => fillEventInfoboxText(event, names)) }
            : packet),
        }
      : {}),
    players: frame.players.map((player, playerIndex) => ({
      ...player,
      name: participantNames.get(playerIndex) ?? player.name,
      ...(player.cardStatePresentation
        ? { cardStatePresentation: fillCardInfoboxTexts(player.cardStatePresentation, names) }
        : {}),
      ...(player.nameIsDefault && participantNames.has(playerIndex)
        && participantNames.get(playerIndex) !== player.name ? { nameIsDefault: false } : {}),
      ...(player.playedCardAnimalZones
        ? { playedCardAnimalZones: projectZones(player.playedCardAnimalZones) }
        : {}),
      ...(player.farmCardAnimalZones
        ? { farmCardAnimalZones: projectZones(player.farmCardAnimalZones) }
        : {}),
      ...(player.borrowedPlayedCardAnimalZones
        ? { borrowedPlayedCardAnimalZones: projectZones(player.borrowedPlayedCardAnimalZones) }
        : {}),
    })),
    ...(frame.log
      ? {
          log: frame.log.map((entry) => {
            if (!entry.params) return entry
            const params: Record<string, unknown> = { ...fillLogInfoboxText(entry.params, names) }
            logPlayerNameKeys.forEach((key) => {
              if (typeof params[key] === 'string') {
                const idKey = key === 'fromPlayer'
                  ? 'fromPlayerId'
                  : key === 'toPlayer'
                    ? 'toPlayerId'
                    : 'playerId'
                const playerId = entry.playerRefs?.[key] ?? (typeof params[idKey] === 'string'
                  ? params[idKey]
                  : (key === 'player' || key === 'playerName')
                      ? entry.playerId
                      : undefined)
                params[key] = (
                  playerId ? namesByPlayerId.get(playerId) : undefined
                ) ?? replacements.get(params[key]) ?? (
                  ambiguousNames.has(params[key]) ? 'Deleted player' : params[key]
                )
              }
            })
            return { ...entry, params }
          }),
        }
      : {}),
    ...(frame.scores
      ? {
          scores: frame.scores.map((score) => ({
            ...score,
            playerName: namesByPlayerId.get(score.playerId) ?? score.playerName,
          })),
        }
      : {}),
  }
}

/** Why a Context has no ended, public Replay; null when it has one. */
export const replayAccessError = (
  row: Pick<ReplayHeaderRow, 'lifecycle' | 'replay_status' | 'status'> | undefined,
): ReplayUnavailableError | null => {
  if (!row) return replayError('unknown_context', 'Game context not found')
  if (row.lifecycle === 'removed') {
    return replayError('context_removed', 'Replay has been removed', 'removed')
  }
  if (row.lifecycle === 'expired') {
    return replayError('context_expired', 'Replay has expired', 'expired')
  }
  if (row.lifecycle === 'active') {
    return replayError('context_changed', 'Game is still active', 'active')
  }
  if (row.replay_status !== 'available' || row.status !== 'completed') {
    return replayError(
      'replay_segment_unavailable',
      'This completed game has no replay archive',
      'completed',
    )
  }
  return null
}

export const readReplayParticipants = async (
  db: StoreDatabase,
  roomId: string,
): Promise<ReplayParticipant[]> => ((await db.prepare(`
  SELECT player_index, display_name, name_is_default, team_index
  FROM game_result_players
  WHERE room_id = ?
  UNION ALL
  SELECT player_index, display_name, name_is_default, NULL AS team_index
  FROM game_termination_players
  WHERE room_id = ?
  ORDER BY player_index
`).all(roomId, roomId)) as ReplayParticipantRow[]).map((participant) => ({
  playerIndex: participant.player_index,
  displayName: participant.display_name,
  ...(participant.name_is_default === 1 ? { nameIsDefault: true } : {}),
  ...(participant.team_index !== null ? { teamIndex: participant.team_index } : {}),
}))

const readReplayTeam = async (db: StoreDatabase, roomId: string): Promise<TeamResultArchive | null> => {
  const row = await db.prepare('SELECT team_mode, team_scoring, team_scores FROM game_results WHERE room_id = ?').get<{
    team_mode: TeamResultArchive['mode'] | null; team_scoring: TeamResultArchive['scoring'] | null; team_scores: TeamResultArchive['scores'] | null
  }>(roomId)
  return row?.team_mode && row.team_scoring && row.team_scores
    ? { mode: row.team_mode, scoring: row.team_scoring, scores: row.team_scores }
    : null
}

export class ReplayStore {
  private readonly db: StoreDatabase

  constructor(db: StoreDatabase) {
    this.db = db
  }

  private async header(roomId: string, withoutPackage = false): Promise<Awaited<AvailableHeader | ReplayUnavailableError>> {
    if (await prereleaseArchiveExpired(this.db, roomId)) return replayError('context_expired', 'Replay has expired', 'expired')
    const row = (await this.db.prepare(`
      SELECT context.lifecycle,
             context.replay_status,
             replay.status,
             replay.schema_version,
             replay.viewer_build_id,
             replay.game_build_id,
             replay.latest_step_no,
             replay.missing_prefix,
             replay.custom_cards_json,
             replay.package_version
      FROM game_contexts AS context
      LEFT JOIN game_replays AS replay ON replay.room_id = context.room_id
      WHERE context.room_id = ?
    `).get(roomId)) as ReplayHeaderRow | undefined
    const refused = replayAccessError(row)
    if (!row || refused) return refused!
    if (withoutPackage && row.package_version !== null) {
      return replayError('replay_unavailable', 'This game is read from its replay package', row.lifecycle)
    }
    if (
      row.schema_version === null
      || row.viewer_build_id === null
      || row.game_build_id === null
      || row.latest_step_no === null
      || row.missing_prefix === null
      || row.custom_cards_json === null
    ) {
      return replayError(
        'replay_segment_unavailable',
        'This completed game has no replay archive',
        'completed',
      )
    }
    try {
      return {
        schemaVersion: row.schema_version,
        viewerBuildId: row.viewer_build_id,
        gameBuildId: row.game_build_id,
        latestStepNo: row.latest_step_no,
        missingPrefix: row.missing_prefix === 1,
        customCards: parseCustomCards(row.custom_cards_json),
      }
    } catch {
      return replayError(
        'replay_segment_unavailable',
        'Replay metadata is unavailable',
        'completed',
      )
    }
  }

  async archiveUnavailable(roomId: string): Promise<ReplayUnavailableError | null> {
    const header = await this.header(roomId)
    return 'ok' in header ? header : null
  }

  private async segmentDescriptors(roomId: string): Promise<Awaited<ReplaySegmentDescriptor[]>> {
    return ((await this.db.prepare(`
      SELECT checkpoint_step_no,
             MIN(step_no) AS first_step_no,
             MAX(step_no) AS last_step_no
      FROM game_replay_steps
      WHERE room_id = ?
      GROUP BY checkpoint_step_no
      ORDER BY checkpoint_step_no
    `).all(roomId)) as ReplaySegmentRow[]).map((row) => ({
      checkpointStepNo: row.checkpoint_step_no,
      firstStepNo: Math.min(row.checkpoint_step_no, row.first_step_no),
      lastStepNo: row.last_step_no,
    }))
  }

  async manifest(roomId: string, { signal }: ReplayReadOptions = {}): Promise<Awaited<ReplayManifestResponse>> {
    continueRead(signal)
    const header = (await this.header(roomId))
    if ('ok' in header) return header
    continueRead(signal)
    const segments = (await this.segmentDescriptors(roomId))
    if (segments.length === 0) {
      return replayError(
        'replay_segment_unavailable',
        'Replay has no readable segments',
        'completed',
      )
    }
    continueRead(signal)
    const participants = await readReplayParticipants(this.db, roomId)
    continueRead(signal)
    const team = await readReplayTeam(this.db, roomId)
    continueRead(signal)
    let steps: ReplayStepSummary[]
    try {
      steps = ((await this.db.prepare(`
        SELECT step_no,
               room_version,
               checkpoint_step_no,
               player_index,
               command_type,
               intent_json,
               frame_hash,
               created_at
        FROM game_replay_steps
        WHERE room_id = ?
        ORDER BY step_no
      `).all(roomId)) as ReplayStepSummaryRow[]).map((step) => ({
        stepNo: step.step_no,
        roomVersion: step.room_version,
        checkpointStepNo: step.checkpoint_step_no,
        playerIndex: step.player_index,
        commandType: step.command_type,
        intent: parseIntent(step.intent_json),
        frameHash: step.frame_hash,
        createdAt: step.created_at,
      }))
    } catch {
      return replayError(
        'replay_segment_unavailable',
        'Replay metadata is unavailable',
        'completed',
      )
    }
    const corruptRanges: ReplayManifest['corruptRanges'] = []
    let expectedStepNo = 0
    for (const step of steps) {
      if (step.stepNo > expectedStepNo) {
        const lastStepNo = step.stepNo - 1
        const nextCheckpointStepNo = segments.find(
          (segment) => segment.checkpointStepNo > lastStepNo,
        )?.checkpointStepNo
        corruptRanges.push({
          firstStepNo: expectedStepNo,
          lastStepNo,
          ...(nextCheckpointStepNo === undefined ? {} : { nextCheckpointStepNo }),
        })
      }
      expectedStepNo = step.stepNo + 1
    }
    if (expectedStepNo <= header.latestStepNo) {
      corruptRanges.push({
        firstStepNo: expectedStepNo,
        lastStepNo: header.latestStepNo,
      })
    }
    return {
      ok: true,
      kind: 'replayManifest',
      apiVersion: 1,
      roomId,
      schemaVersion: header.schemaVersion,
      viewerBuildId: header.viewerBuildId,
      gameBuildId: header.gameBuildId,
      firstStepNo: 0,
      lastStepNo: header.latestStepNo,
      missingPrefix: header.missingPrefix,
      participants,
      ...(team ? { team } : {}),
      segments,
      steps,
      corruptRanges,
      customCards: header.customCards,
    }
  }

  async segment(
    roomId: string,
    checkpointStepNo: number,
    { signal, withoutPackage, maxStepBytes }: ReplayReadOptions & { maxStepBytes?: number } = {},
  ): Promise<Awaited<ReplaySegmentResponse>> {
    continueRead(signal)
    const header = (await this.header(roomId, withoutPackage))
    if ('ok' in header) return header
    continueRead(signal)
    const descriptor = (await this.segmentDescriptors(roomId))
      .find((segment) => segment.checkpointStepNo === checkpointStepNo)
    if (!descriptor) {
      return replayError(
        'replay_segment_unavailable',
        'Replay segment not found',
        'completed',
      )
    }
    continueRead(signal)
    const rows = (await this.db.prepare(`
      SELECT step_no,
             room_version,
             checkpoint_step_no,
             player_index,
             command_type,
             intent_json,
             payload_kind,
             payload_gzip,
             frame_hash,
             created_at
      FROM game_replay_steps
      WHERE room_id = ? AND checkpoint_step_no = ?
      ORDER BY step_no
    `).all(roomId, checkpointStepNo)) as ReplayStepRow[]
    continueRead(signal)
    const participantNames = new Map(
      (await readReplayParticipants(this.db, roomId)).map((participant) => [
        participant.playerIndex,
        participant.displayName,
      ]),
    )
    let previousFrame: JsonValue | null = null
    let stepBytes = 0
    const steps: ReplayFrameStep[] = []
    try {
      for (const row of rows) {
        // Each Frame is decoded synchronously; yielding between Frames lets
        // lease heartbeats and other requests run and delivers aborts.
        if (steps.length > 0) await nextTurn()
        continueRead(signal)
        if (
          row.checkpoint_step_no !== checkpointStepNo
          || (steps.length === 0 && (
            row.step_no !== checkpointStepNo
            || row.payload_kind !== 'checkpoint'
          ))
        ) throw new Error('invalid replay segment boundary')
        const frame = decodeReplayFrame(previousFrame, {
          payloadKind: row.payload_kind,
          payloadGzip: row.payload_gzip,
          checkpointStepNo: row.checkpoint_step_no,
          frameHash: row.frame_hash,
        })
        previousFrame = frame
        const serializedFrame = frame as unknown as ReplayGameState
        const step: ReplayFrameStep = {
          stepNo: row.step_no,
          roomVersion: row.room_version,
          checkpointStepNo: row.checkpoint_step_no,
          playerIndex: row.player_index,
          commandType: row.command_type,
          intent: parseIntent(row.intent_json),
          frameHash: row.frame_hash,
          createdAt: row.created_at,
          frame: projectReplayParticipantNames(serializedFrame, participantNames),
        }
        if (maxStepBytes !== undefined) {
          stepBytes += Buffer.byteLength(JSON.stringify(step))
          if (stepBytes > maxStepBytes) return replayResponseTooLarge()
        }
        steps.push(step)
      }
    } catch (error) {
      if (error instanceof ReplayReadAbortedError) throw error
      continueRead(signal)
      const nextCheckpointStepNo = (await this.segmentDescriptors(roomId))
        .find((segment) => segment.checkpointStepNo > checkpointStepNo)
        ?.checkpointStepNo
      return {
        ...replayError(
          'replay_segment_unavailable',
          'Replay segment failed its integrity check',
          'completed',
        ),
        unavailableRange: {
          firstStepNo: descriptor.firstStepNo,
          lastStepNo: descriptor.lastStepNo,
          ...(nextCheckpointStepNo === undefined ? {} : { nextCheckpointStepNo }),
        },
      }
    }
    return {
      ok: true,
      kind: 'replaySegment',
      apiVersion: 1,
      roomId,
      schemaVersion: header.schemaVersion,
      viewerBuildId: header.viewerBuildId,
      checkpointStepNo,
      steps,
    }
  }

  async anchor(
    roomId: string,
    stepNo: number,
    expectedHash: string,
    { signal, withoutPackage }: ReplayReadOptions = {},
  ): Promise<Awaited<ReplayAnchorResponse>> {
    continueRead(signal)
    const header = (await this.header(roomId, withoutPackage))
    if ('ok' in header) return header
    continueRead(signal)
    const row = (await this.db.prepare(`
      SELECT checkpoint_step_no, frame_hash
      FROM game_replay_steps
      WHERE room_id = ? AND step_no = ?
    `).get(roomId, stepNo)) as ReplayAnchorRow | undefined
    if (!row || row.frame_hash !== expectedHash) {
      return replayError(
        'anchor_mismatch',
        'Replay anchor does not match the archived frame',
        'completed',
      )
    }
    const segment = (await this.segment(roomId, row.checkpoint_step_no, { signal }))
    if (!segment.ok) {
      return {
        ...segment,
        verifiedAnchor: { stepNo, frameHash: expectedHash },
      }
    }
    const step = segment.steps.find((candidate) => candidate.stepNo === stepNo)
    if (!step) {
      return replayError(
        'anchor_mismatch',
        'Replay anchor does not match the archived frame',
        'completed',
      )
    }
    return {
      ok: true,
      kind: 'replayAnchor',
      apiVersion: 1,
      roomId,
      schemaVersion: header.schemaVersion,
      viewerBuildId: header.viewerBuildId,
      anchor: { stepNo, frameHash: expectedHash },
      step,
    }
  }
}
