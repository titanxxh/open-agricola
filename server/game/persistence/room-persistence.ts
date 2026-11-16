import type { ExecutionStamp } from '../execution-access'
import type { OwnerToken } from '../room-directory'
import type { RoomInputWindow } from '../command-input'
import type { CommandReceiptWrite } from '../command-store'
import type { PersistedSessionSnapshot } from '../../../shared/session/serialization.ts'
import type { CustomCardData } from '../../../shared/cards/session-card-context.ts'
import type { RoomAccess } from '../../../shared/contract/room-access'
import type { GameCreationRecord, SoloHandMode } from '../../../shared/contract/game-creation'
import type { TeamResultArchive } from '../../../shared/contract/team'
import type { TeamRoomMember } from '../../../shared/contract/team-room'

import type { GameEndProposal, GameTermination } from '../../../shared/contract/protocol/game-termination'

export type RoomWriteOptions = { executionStamp?: ExecutionStamp; owner?: OwnerToken; expectedVersion?: number | null; retiredOwner?: OwnerToken; retiredVersion?: number; resume?: boolean; retireRoomId?: string; retiredTermination?: GameTermination; receipt?: CommandReceiptWrite }

export type RoomStatus = 'waiting' | 'playing' | 'finished'

export type RoomMeta = {
  teamMembers?: TeamRoomMember[]
  endProposal?: GameEndProposal | null
  awaitingRematchPlayers?: boolean
  executionStamp?: ExecutionStamp
  owner?: OwnerToken
  inputWindow?: RoomInputWindow | null
  createdBy: string | null
  access?: RoomAccess
  startedAt?: number | null
  maxPlayers: number
  soloHandMode?: SoloHandMode
  customCardDbIds: string[]
  customCards?: CustomCardData[]
  replayRecording?: boolean
  replayViewerBuildId?: string
  replayGameBuildId?: string
  replayPackageVersion?: number
  enableParentCards?: boolean
  draftParents?: boolean
  enableThroughTheSeasons?: boolean
  enableFarmersOfTheMoor?: boolean
  enableMoorBalanceRules?: boolean
  allowIncompleteFarmersOfTheMoorMinorDeal?: boolean
  enableIrrigation?: boolean
  enableSnakeOpening?: boolean
  cardEdition?: 'classic'
  classicDeckIds?: string[]
  hotseat?: boolean
  status: RoomStatus
  colorConfirmationPlayerIndex?: number
  players: Array<{ userId: string; playerIndex: number }>
}

export type RoomSnapshot = {
  creationConfiguration?: GameCreationRecord
  version?: number
  id: string
  serialized: PersistedSessionSnapshot | null
  meta: RoomMeta
  updatedAt: number
}

export type RestoreOptions = {
  now: number
  waitingTtlMs: number
  playingTtlMs: number
  excludeIds?: ReadonlyArray<string>
}

export type GameResultPlayer = {
  playerIndex: number
  gamePlayerId: string
  userId: string | null
  displayName: string
  nameIsDefault?: boolean
  score: number
  teamIndex?: number
}

export type GameResult = {
  roomId: string
  startedAt: number
  finishedAt: number
  roundsPlayed: number
  playerCount: number
  communityDeck: boolean
  parentCards: boolean
  throughTheSeasons: boolean
  farmersOfTheMoor: boolean
  moorBalanceRules?: boolean
  irrigation?: boolean
  snakeOpening: boolean
  cardEdition?: 'classic'
  classicDeckIds?: string[]
  players: GameResultPlayer[]
  team?: TeamResultArchive
}

export interface RoomPersistence {
  terminate(id: string, termination: GameTermination, options?: RoomWriteOptions): Promise<void> | void
  load(id: string): Promise<RoomSnapshot | null> | RoomSnapshot | null
  save(id: string, serialized: PersistedSessionSnapshot | null, meta: RoomMeta, options?: RoomWriteOptions): Promise<void> | void
  discard(id: string, options?: RoomWriteOptions): Promise<void> | void
  hasRoomId(id: string): Promise<boolean> | boolean
  listRestorable(opts: RestoreOptions): Promise<RoomSnapshot[]> | RoomSnapshot[]
}
