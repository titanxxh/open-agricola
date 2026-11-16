import type { FenceSegment, FenceSegmentSource, GameState, PlayerState, Resource } from '../contract/types'
import type { DraftMode } from '../draft/types'
import type { SoloHandMode } from '../contract/game-creation'
import type { CardEdition } from '../contract/card-edition'
import { exposedRevisedDeckIds, type RevisedDeckId } from '../contract/fgh-decks'
import { createSeededRng, shuffleWithRng, type GameSeed } from '../utils/rng'
import { tryAddRoomTile } from '../domain/farmyard'
import { findPlayerById } from '../domain/player'
import {
  emptyResources,
  extendedResourceKeyList,
  resourceKeyList,
  harvestRounds,
  createRoundOpenById,
  roundStageActions,
  roundStageSlots,
} from '../contract/state-constants'

export { emptyResources, extendedResourceKeyList, resourceKeyList, harvestRounds, createRoundOpenById }

const ownFenceSource = (ownerPlayerId: string): FenceSegmentSource => ({
  kind: 'own',
  ownerPlayerId,
})

const normalizeFenceSegmentSource = (
  input: unknown,
  ownerPlayerId: string,
): FenceSegmentSource => {
  if (!input || typeof input !== 'object') return ownFenceSource(ownerPlayerId)
  const source = input as { kind?: unknown; ownerPlayerId?: unknown }
  if (source.kind === 'borrowed' && typeof source.ownerPlayerId === 'string') {
    return { kind: 'borrowed', ownerPlayerId: source.ownerPlayerId }
  }
  if (
    source.kind === 'own' &&
    source.ownerPlayerId === ownerPlayerId
  ) {
    return { kind: 'own', ownerPlayerId }
  }
  return ownFenceSource(ownerPlayerId)
}

export const normalizeFenceSegments = (
  input: unknown,
  ownerPlayerId: string,
): FenceSegment[] => {
  if (!Array.isArray(input)) return []
  return input
    .map((entry): FenceSegment | null => {
      if (entry && typeof entry === 'object' && 'edge' in entry) {
        const e = entry as { edge: unknown; type?: unknown; source?: unknown }
        if (typeof e.edge === 'string') {
          return {
            edge: e.edge,
            type: e.type === 'palisade' ? 'palisade' : 'fence',
            source: normalizeFenceSegmentSource(e.source, ownerPlayerId),
          }
        }
      }
      return null
    })
    .filter((s): s is FenceSegment => s !== null)
}

export const defaultSandboxDeckIds: readonly RevisedDeckId[] = exposedRevisedDeckIds()
export type DefaultSandboxDeckId = RevisedDeckId
export const defaultSandboxPlayerNames = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5', 'Player 6'] as const

export type InitialStateOptions = {
  teamConfig?: import('../contract/team').TeamConfiguration
  teamAssignments?: number[]
  playerCount?: number
  soloHandMode?: SoloHandMode
  extraMinorIds?: string[]
  extraOccupationIds?: string[]
  deckIds?: string[]
  cardEdition?: CardEdition
  classicDeckIds?: string[]
  playerNames?: string[]
  draftMode?: DraftMode
  draftPoolSize?: number
  enableCommunityDeck?: boolean
  enableParentCards?: boolean
  enableThroughTheSeasons?: boolean
  enableFarmersOfTheMoor?: boolean
  enableMoorBalanceRules?: boolean
  allowIncompleteFarmersOfTheMoorMinorDeal?: boolean
  enableSnakeOpening?: boolean
  draftParents?: boolean
  parentSelectionSeed?: number
  ordinaryCardDeckSeed?: number
}

export const generateRoundActionOrder = (seed: GameSeed) => {
  const rng = createSeededRng(seed, 'round-action-order')
  const order: (string | null)[] = []
  roundStageSlots.forEach(({ stage, count }) => {
    const pool = roundStageActions[stage] ?? []
    const shuffled = shuffleWithRng(pool, rng)
    for (let index = 0; index < count; index += 1) {
      order.push(shuffled[index] ?? null)
    }
  })
  return order
}

export const defaultPlayerColors: PlayerState['color'][] = [
  'red',
  'yellow',
  'blue',
  'black',
  'green',
  'purple',
]

export const applyRoundGrowth = (state: GameState) => {
  const roundOpenById = createRoundOpenById(state.roundActionOrder)
  state.actionSpaces.forEach((space) => {
    const openRound = roundOpenById.get(space.id) ?? space.roundAvailable
    if (state.round >= openRound) {
      Object.entries(space.gainPerRound).forEach(([key, value]) => {
        const amount = value ?? 0
        space.resources[key as keyof Resource] += amount
      })
    }
  })
}

export const applyFutureMeeples = (
  state: GameState,
  options: { skipResourceReceive?: boolean; keepActionTokens?: boolean } = {},
) => {
  if (state.futureMeeples.length === 0) return
  const remaining: GameState['futureMeeples'] = []
  state.futureMeeples.forEach((entry) => {
    if (entry.round !== state.round) {
      remaining.push(entry)
      return
    }
    const player = findPlayerById(state, entry.playerId)
    if (!player) return
    Object.entries(entry.resources).forEach(([key, value]) => {
      const amount = value ?? 0
      if (key === 'field' || key === 'stable' || key === 'forest' || key === 'moor') return
      if (options.skipResourceReceive) return
      player.resources[key as keyof Resource] += amount
    })
    if (entry.roomType && player.houseType === entry.roomType) {
      tryAddRoomTile(player, entry.roomType)
    }
    if (options.keepActionTokens) {
      const resources: GameState['futureMeeples'][number]['resources'] = {}
      for (const key of ['field', 'stable', 'forest', 'moor'] as const) {
        const amount = entry.resources[key] ?? 0
        if (amount > 0) resources[key] = amount
      }
      if (Object.keys(resources).length > 0) {
        remaining.push({
          id: entry.id,
          cardId: entry.cardId,
          playerId: entry.playerId,
          round: entry.round,
          actionId: entry.actionId,
          resources,
          ...(entry.actionContext ? { actionContext: entry.actionContext } : {}),
        })
      }
    }
  })
  state.futureMeeples = remaining
}
