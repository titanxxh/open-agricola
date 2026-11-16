import type { TeamResultArchive } from '../team'
import type { GameTermination } from './game-termination'

export type GameContextLifecycle = 'active' | 'completed' | 'terminated' | 'expired' | 'removed'

/** `expired`: the replay passed its seven-day retention (ADR 0053); the termination record stays. */
export type TerminatedGameContextDescriptor = {
  ok: true
  roomId: string
  lifecycle: 'terminated'
  termination: GameTermination
} & (
  | { replayStatus: 'available'; replay: NonNullable<CompletedGameContextDescriptor['replay']> }
  | { replayStatus: 'expired' }
)

export type ActiveGameContextDescriptor = {
  ok: true
  roomId: string
  lifecycle: 'active'
  phase: 'waiting' | 'playing'
  playerIndex: number | null
  roomVersion: number
  stepNo: number
  expiresAt?: number
}

export type CompletedGameContextDescriptor = {
  ok: true
  roomId: string
  lifecycle: 'completed'
  /** `expired`: the replay passed its seven-day retention (ADR 0053); the result stays. */
  replayStatus: 'available' | 'legacy_no_replay' | 'expired'
  result: {
    startedAt: number
    finishedAt: number
    roundsPlayed: number
    playerCount: number
    enableCommunityDeck: boolean
    enableParentCards: boolean
    enableThroughTheSeasons: boolean
    enableFarmersOfTheMoor: boolean
    enableMoorBalanceRules?: boolean
    enableSnakeOpening: boolean
    /** Present only for a classic game (ADR 0049); absent means revised. */
    cardEdition?: 'classic'
    classicDeckIds?: string[]
    team?: TeamResultArchive
    players: Array<{
      playerIndex: number
      displayName: string
      nameIsDefault?: boolean
      score: number
      teamIndex?: number
    }>
  }
  replay?: {
    firstStepNo: number
    lastStepNo: number
    missingPrefix: boolean
    schemaVersion: number
    viewerBuildId: string
    /** Set when the game has a public Replay package; absent games use the v1 Replay. */
    packageVersion?: number
  }
}

export type ExpiredGameContextDescriptor = {
  ok: true
  roomId: string
  lifecycle: 'expired'
}

export type RemovedGameContextDescriptor = {
  ok: true
  roomId: string
  lifecycle: 'removed'
  reason: 'moderation' | 'legal' | 'removed'
}

export type GameContextDescriptor =
  | ActiveGameContextDescriptor
  | CompletedGameContextDescriptor
  | TerminatedGameContextDescriptor
  | ExpiredGameContextDescriptor
  | RemovedGameContextDescriptor

export type GameContextErrorCode =
  | 'invalid_context_link'
  | 'login_required'
  | 'not_participant'
  | 'unknown_context'
  | 'anchor_mismatch'
  | 'context_changed'
  | 'context_expired'
  | 'context_removed'
  | 'rate_limited'
  | 'replay_segment_unavailable'
  /** The public Replay package is not built yet. */
  | 'replay_preparing'
  /** There is no public Replay package and none will be built. */
  | 'replay_unavailable'
  | 'viewer_unavailable'

export type GameContextError = {
  ok: false
  code: GameContextErrorCode
  message: string
  lifecycle?: GameContextLifecycle
  returnTo?: string
}

export type GameContextResponse = GameContextDescriptor | GameContextError
