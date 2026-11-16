import type { CommandIdentity, CommandInput, CommandScope, CommandReceipt, CommandErrorCode } from './commands'
import type { OutcomeRehearsalCommand, OutcomeRehearsalUpdate } from './outcome-rehearsal'
import type { RoomHistoryPage } from './history'
import type { CommitSelectionPayload } from './commit-selection'
import type { FenceSelectionPayload, FenceSelectionQuote, StateUpdateEnvelope } from './game'
import type { GameContextErrorCode, GameContextLifecycle } from './game-context'
import type { DraftMode, DraftPickPayload } from '../../draft/types'
import type { ParentSelectionSubmission, PlayerPreferences, PlayerState } from '../types'
import type { MoorSpecialActionId } from '../../moor/types'
import type { RoomAccess, RoomAccessErrorCode } from '../room-access'
import type { SoloHandMode } from '../game-creation'
import type { SoloHandSelectionSubmission } from '../solo-hand-selection'
import type { CardEdition, ClassicAdmissionErrorCode, ClassicPoolShortfall } from '../card-edition'
import type { TeamWaitingRoomState } from '../team-room'

import type { GameEndProposal } from './game-termination'

type MoorSpecialActionPayload = {
  tile?: { row: number; col: number }
}

type ClientCommandBody =
  | { type: 'auth'; token: string }
  | { type: 'getCommandScope'; scopeId?: string; clientCapabilities?: readonly import('../client-capabilities').ClientCapability[] }
  | { type: 'getCommandReceipt'; identity: CommandIdentity }
  | { type: 'action'; spaceId: string }
  | { type: 'specialAction'; cardId: string; actionId: MoorSpecialActionId; payload?: MoorSpecialActionPayload }
  | { type: 'choice'; value: string; payload?: Record<string, unknown> }
  | { type: 'anytime'; actionId: string }
  | { type: 'ordinaryDrawKeep'; playerIndex: number; choiceId: string; keepCardId: string }
  | {
      type: 'commitSelection'
      playerIndex: number
      payload: CommitSelectionPayload
    }
  | { type: 'roundEnd' }
  | { type: 'parentSubmit'; playerIndex: number; selection: ParentSelectionSubmission }
  | { type: 'soloHandSubmit'; playerIndex: number; selection: SoloHandSelectionSubmission }
  | { type: 'undoStep' }
  | { type: 'undoAction' }
  | { type: 'newGame'; seed?: number }
  | { type: 'loadGame'; state: unknown }
  | { type: 'devSetResources'; playerIndex: number; resources: Record<string, number> }
  | { type: 'devSetRound'; round: number }
  | { type: 'devDrawCard'; playerIndex: number; cardId: string }
  | { type: 'devPlayCard'; playerIndex: number; cardId: string }
  | { type: 'devCreatePasture'; playerIndex: number }
  | { type: 'getState'; unredacted?: boolean }
  | { type: 'getHistory'; cursor?: string }
  | { type: 'spectateRoom'; roomId: string }
  | { type: 'startOutcomeRehearsal'; playerIndex: number; offerId: string; expectedVersion: number }
  | (OutcomeRehearsalCommand & { playerIndex: number; expectedVersion: number })
  | { type: 'quoteFenceSelection'; playerIndex: number; requestKey: string; payload: FenceSelectionPayload; expectedVersion: number }
  | {
      type: 'createRoom'
      teamConfig?: import('../team').TeamConfiguration
      access?: RoomAccess
      maxPlayers?: number
      soloHandMode?: SoloHandMode
      sourceGameContextId?: string
      name?: string
      customCardIds?: string[]
      /** When true, include community-deck cards in the deal pool. Default false. */
      enableCommunityDeck?: boolean
      /** When true, start the Parent Cards expansion selection phase before play. Default false. */
      enableParentCards?: boolean
      /** When false, deal one Parent Card pair directly instead of opening parent selection. Default true. */
      draftParents?: boolean
      /** When true, enable the Through the Seasons game variant. Default false. */
      enableThroughTheSeasons?: boolean
      /** When true, enable the Farmers of the Moor game variant. Default false. */
      enableFarmersOfTheMoor?: boolean
      /** Optional BGA card balance rules; only effective with Farmers of the Moor. */
      enableMoorBalanceRules?: boolean
      allowIncompleteFarmersOfTheMoorMinorDeal?: boolean
      /** When true, enable the Snake Opening game variant. Default false. */
      enableSnakeOpening?: boolean
      /**
       * Card Edition (ADR 0049). Absent or `'revised'` deals revised cards; `'classic'` is admitted only while the
       * classic switch is on and deals only eligible cards of `classicDeckIds`.
       */
      cardEdition?: CardEdition
      /** Chosen Classic Decks (`CE`, `CI`, …); normalized, with the default decks when none is left. Classic only. */
      classicDeckIds?: string[]
      /** Optional simultaneous card-draft. Absent / 'none' keeps classic hand-deal behaviour. */
      draftMode?: DraftMode
      /** Pool size per card type (7..10). Only applied when draftMode === 'simultaneous'. */
      draftPoolSize?: number
      /**
       * Local hotseat: one person plays every seat from this connection. The
       * room is hidden from the lobby list and only its creator can rejoin.
       */
      hotseat?: boolean
    }
  | {
      type: 'joinRoom'
      roomId: string
      intent?: 'join' | 'resume'
      name?: string
      requestedPlayerIndex?: number
    }
  | { type: 'setPlayerColor'; color: PlayerState['color'] }
  | { type: 'confirmPlayerColor' }
  | { type: 'startTeamGame' }
  | { type: 'setTeam'; memberId?: string; teamIndex: number; swapMemberId?: string }
  | { type: 'dissolveRoom' }
  | { type: 'proposeGameEnd'; intent: 'end' | 'rematch' }
  | { type: 'respondGameEnd'; proposalId: string; agree: boolean }
  | { type: 'withdrawGameEnd'; proposalId: string }
  | { type: 'getGameEndProposal' }
  | { type: 'draftSubmit'; playerId: string; pick: DraftPickPayload }
  /** Changes a controlled seat's settings (#2039); a recorded step, never undo history. */
  | { type: 'setPlayerPreferences'; playerIndex: number; preferences: PlayerPreferences }

export type ClientCommand = ClientCommandBody & { requestId?: string; commandContext?: CommandIdentity & Partial<CommandInput> & { roomId?: string; allocationId?: string } }

export type RoomTeamErrorCode = 'team_change_failed' | 'team_start_failed'

export type RoomColorErrorCode = 'color_unavailable' | 'color_locked' | 'invalid_color' | 'color_save_failed' | 'color_confirmation_unavailable' | 'color_confirmation_failed'

export type SpectatingEndReason = 'offline' | 'completed' | 'terminated' | 'removed'

export type RoomViewer = { kind: 'participant'; playerIndex: number; controlledPlayerIndexes?: number[]; visiblePlayerIds?: string[] }
  | { kind: 'spectator' } | { kind: 'team-member'; memberId: string }

export type ServerEvent =
  | ({ type: 'teamRoomWaiting' } & TeamWaitingRoomState)
  | { type: 'roomSpectated'; roomId: string }
  | { type: 'spectatingEnded'; roomId: string; reason: SpectatingEndReason }
  | { type: 'gameEndProposal'; roomId: string; proposal: GameEndProposal | null }
  | { type: 'gameTerminated'; roomId: string }
  | { type: 'commandScope'; scope: CommandScope; requestId?: string }
  | { type: 'commandReceipt'; status: 'completed'; receipt: CommandReceipt; requestId?: string }
  | { type: 'commandReceipt'; status: 'pending' | 'unknown'; identity: CommandIdentity; requestId?: string }
  | { type: 'outcomeRehearsalUpdate'; roomId: string; version: number; playerIndex: number; update: OutcomeRehearsalUpdate; requestId?: string }
  | { type: 'fenceSelectionQuote'; roomId: string; version: number; quote: FenceSelectionQuote; requestId?: string }
  | { type: 'historyPage'; roomId: string; page: RoomHistoryPage; requestId?: string }
  | StateUpdateEnvelope
  | {
      type: 'error'
      error: string
      code?: RoomColorErrorCode | 'team_change_failed' | 'team_start_failed' | RoomAccessErrorCode | GameContextErrorCode | CommandErrorCode | ClassicAdmissionErrorCode | 'seat_replaced' | 'history_branch_changed' | 'history_projection_changed' | 'player_slot_required' | 'room_capacity_reached'
      lifecycle?: GameContextLifecycle
      shortfall?: ClassicPoolShortfall
      requestId?: string
    }
  | { type: 'authOk'; userId: string; username: string }
  | { type: 'roomCreated'; roomId: string; playerIndex: number; maxPlayers: number; playerColors: PlayerState['color'][]; hotseat?: boolean;
      controlledPlayerIndexes?: number[]; visiblePlayerIds?: string[] }
  | {
      type: 'roomJoined'
      roomId: string
      playerIndex: number
      controlledPlayerIndexes?: number[]
      visiblePlayerIds?: string[]
      status: 'waiting' | 'playing'
      players: Array<{ playerIndex: number; name: string; connected: boolean }>
      maxPlayers: number
      playerColors: PlayerState['color'][]
      colorConfirmationPlayerIndex?: number
      /** One device plays every seat; the client may act for any of them. */
      hotseat?: boolean
    }
  | {
      type: 'roomWaiting'
      roomId: string
      players: Array<{ playerIndex: number; name: string; connected: boolean }>
      maxPlayers: number
      playerColors: PlayerState['color'][]
      colorConfirmationPlayerIndex?: number
    }
  | { type: 'gameStarted' }
  | { type: 'playerJoined'; playerIndex: number; name: string; playerCount: number; maxPlayers: number }
  | { type: 'playerDisconnected'; playerIndex: number }
  | { type: 'roomDissolved'; roomId: string; reason?: 'card_takedown' }
  | { type: 'roomPersistencePaused'; roomId: string }
  | { type: 'roomPersistenceResumed'; roomId: string }
  | { type: 'seat_replaced'; roomId: string; playerIndex: number }

export type RoomSummary = {
  teamConfig?: import('../team').TeamConfiguration
  id: string
  playerCount: number
  maxPlayers: number
  createdBy?: string
  status?: 'waiting' | 'playing'
  canSpectate?: boolean
  access?: RoomAccess['kind']
  /** Present only for a classic game (ADR 0049); absent means revised. */
  cardEdition?: 'classic'
}
