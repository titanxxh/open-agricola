import type { InputWindow } from './commands'
import type { SeasonalGrant } from '../seasonal-grant'
import type { HistoryWindow } from './history'
import type { InteractionState, PlayerState, Resource } from '../../contract/types'
import type { SerializedGameState } from '../../session/serialization'
import type { PlayerScoreSummary } from '../../domain'
import type { CardDefinition } from '../cards'
import type { PrivateGameEvent as RuntimePrivateGameEvent } from '../private-events'
import type { SeasonalAdjustment } from '../seasonal-adjustments'

export type {
  PrivateDraftUpdatedEvent,
  PrivateGameEvent,
  PrivateHandChangedEvent,
  PrivatePromptShownEvent,
} from '../private-events'

export type CustomCardDef = {
  cardType: 'minor' | 'occupation'
  cardJson: CardDefinition
  artUrl?: string | null
}

export type FenceSelectionPayload = {
  edges: string[]
  palisadeEdges?: string[]
  fenceSources?: Record<string, string>
}

export type FenceSelectionQuote = {
  requestKey: string
  woodCost: number
  affordable: boolean
  valid: boolean
  error: string | null
}

export type ActionDetailEffects = {
  buildRoom?: number
  buildStables?: number
  growFamily?: number
  plow?: number
  sowGrain?: number
  sowVegetable?: number
  renovate?: { from: PlayerState['houseType']; to: PlayerState['houseType'] }
  fencing?: number
  palisading?: number
  buildCanals?: number
  plantFruitTrees?: number
  growFruitTrees?: number
  improvements?: string[]
  minorImprovements?: string[]
  startPlayer?: boolean
  bakeBread?: { count: number; food: number }
}

export type ActionDetailParts = {
  seasonalGrant?: SeasonalGrant
  gains?: Partial<Resource>
  costs?: Partial<Resource>
  effects?: ActionDetailEffects
  bonusSources?: string[]
  seasonalAdjustments?: SeasonalAdjustment[]
}

export type PublicEventCancellation = {
  reason: 'undoStep' | 'undoAction' | 'provisionalContinuationRollback'
  previousMaxSeq: number
  nextMaxSeq: number
  canceledEventIds: string[]
  canceledSeqs: number[]
}

export type RedactedPrivatePromptInteraction =
  Omit<Extract<InteractionState, { stateId: 'wait' }>, 'request' | 'allowedCommands' | 'anytimeActions'> & {
    request: {
      kind: 'private-prompt'
      playerIndex: number
      promptKind: string
      sourceCard?: string
      promptKey?: string
    }
    allowedCommands: []
    anytimeActions: []
  }

export type ClientInteractionState = InteractionState | RedactedPrivatePromptInteraction

export type GameSyncPayload = {
  teamScores?: import('../team').TeamScoreSummary[]
  state: SerializedGameState
  historyWindow?: HistoryWindow
  interaction: ClientInteractionState
  privateEvents?: RuntimePrivateGameEvent[]
  publicEventCancellations?: PublicEventCancellation[]
  scores: PlayerScoreSummary[] | null
  pastureCapacities?: Record<string, Record<string, number>>
  historyLength: number
  hasActionStartSnapshot: boolean
  ok: boolean
  actionAvailability?: Record<string, boolean>
  cardAvailability?: Record<string, boolean>
  error?: string
  cardWarnings?: string[]
  customCardDefs?: CustomCardDef[]
  waitingSeatIndexes?: number[]
}

export type StateUpdateCause =
  | 'action'
  | 'choice'
  | 'anytime'
  | 'reorg'
  | 'feed'
  | 'undo'
  | 'dev'
  | 'reconnect'
  | 'draftSubmit'
  | 'preferences'

export type StateUpdateEnvelope = {
  type: 'stateUpdate'
  inputWindow?: InputWindow
  roomId: string
  version: number
  sync: 'snapshot'
  connectedPlayerIndexes?: number[]
  cause: StateUpdateCause
  requestId?: string
  payload: GameSyncPayload
  emittedAt: number
}

export type HistoryReferenceEnvelope = Omit<StateUpdateEnvelope, 'sync' | 'payload'> & {
  sync: 'history-reference'
  baseVersion: number
  branchId: string
  payload: Omit<GameSyncPayload, 'state' | 'historyWindow'> & {
    state: Omit<SerializedGameState, 'log' | 'events' | 'publicEventArchive'>
  }
}
