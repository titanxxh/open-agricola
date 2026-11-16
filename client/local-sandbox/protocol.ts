import type { PublicSandboxInputs, PublicSandboxWorkerLease } from '../../shared/contract/public-sandbox'
import type { CardEdition, CardEditionAdmissionErrorCode, CardPoolShortfall } from '../../shared/contract/card-edition'
import type { OutcomeRehearsalCommand, OutcomeRehearsalOffer, OutcomeRehearsalUpdate } from '../../shared/contract/protocol/outcome-rehearsal'
import type { GameSyncPayload } from '../../shared/contract/protocol/game.ts'
import type { PersistedSessionSnapshot } from '../../shared/session/serialization.ts'
import type { SyncPayloadMode } from '../../shared/session/sync-payload.ts'
import type { CustomCardData } from '../../shared/cards/session-card-context.ts'

export const LOCAL_SANDBOX_SCHEMA_VERSION = 1

export type LocalCardInput = {
  cardType: 'minor' | 'occupation'
  cardJson: CustomCardData['cardJson']
  source: string | null
  artUrl?: string | null
}

export type LocalGameConfig = {
  instanceId?: string
  cards: LocalCardInput[]
  playerCount: number
  deckIds?: string[]
  cardEdition?: CardEdition
  classicDeckIds?: string[]
  enableThroughTheSeasons?: boolean
  enableParentCards?: boolean
  enableCommunityDeck?: boolean
  enableFarmersOfTheMoor?: boolean
  allowIncompleteFarmersOfTheMoorMinorDeal?: boolean
  enableSnakeOpening?: boolean
  seed?: number
}

export type ViewerSpec = {
  visiblePlayerIds: readonly string[]
  mode: SyncPayloadMode
}

export type PersistedLocalGame = {
  schemaVersion: number
  config: LocalGameConfig
  serializedState: PersistedSessionSnapshot
}

export type LocalRehearsalInput = { type: 'startOutcomeRehearsal'; offerId: string } | OutcomeRehearsalCommand
export type LocalSnapshot = {
  payload: GameSyncPayload
  persist: PersistedLocalGame
  rehearsalOffer?: OutcomeRehearsalOffer & { playerIndex: number }
}

export type LocalSandboxRequest =
  | { admission?: PublicSandboxWorkerLease; id: number; kind: 'init'; config: LocalGameConfig; viewer: ViewerSpec }
  | { admission?: PublicSandboxWorkerLease; id: number; kind: 'restore'; persisted: PersistedLocalGame; viewer: ViewerSpec }
  | { admission?: PublicSandboxWorkerLease; id: number; kind: 'rehearse'; playerIndex: number; input: LocalRehearsalInput; viewer: ViewerSpec }
  | { admission?: PublicSandboxWorkerLease; id: number; kind: 'call'; method: string; args: unknown[]; viewer: ViewerSpec }

export type LocalSandboxResponse =
  | { kind: 'ready'; origin?: string }
  | ({ kind: 'result'; id: number; ok: true } & LocalSnapshot)
  | { kind: 'result'; id: number; ok: true; update: OutcomeRehearsalUpdate }
  | { kind: 'result'; id: number; ok: true; raw: unknown }
  | { kind: 'result'; id: number; ok: false; error: string; code?: CardEditionAdmissionErrorCode; shortfall?: CardPoolShortfall }
