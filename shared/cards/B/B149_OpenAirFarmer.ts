import { defineOccupationCard } from '../card-source'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import type { FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { PaymentSolver } from '../../actions/payment'
import { getFarmyardTilePositions, isFarmyardBorderEdge } from '../../domain/farmyard-geometry'
import { playerBoard } from '../../domain/player-board'
import { getAvailableStableSupplyCount, getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { getCardFallbackFenceSupplies } from '../card-rule-contributions'
import { collectLockedFarmTileKeys } from '../card-effects'
import { playerCanBuildPalisades } from '../helpers/card-type'

const CARD_ID = 'B149_OpenAirFarmer'

const FENCE_POLICY = {
  sourcePolicy: 'ownOnly' as const,
  segmentBounds: { total: { min: 1, max: 6 } },
  newPastureBounds: {
    count: { min: 1, max: 1 },
    totalSize: { min: 2, max: 2 },
  },
  costPolicy: { fence: { wood: 0 }, fixedWood: 2 },
  cancelPolicy: 'forbidCancel' as const,
  pastureBounds: {
    newPastures: { min: 1, max: 1 },
    changedPastures: { min: 1, max: 1 },
    newPastureSize: { min: 2, max: 2 },
  },
}

const FENCE_CONTEXT = { trueAction: false, fencePolicy: FENCE_POLICY }

const STABLES_REMOVED = 3

const dominoEdges = ({ row, col }: FarmTilePosition, horizontal: boolean): string[] => horizontal
  ? [`H-${row}-${col}`, `H-${row}-${col + 1}`, `H-${row + 1}-${col}`, `H-${row + 1}-${col + 1}`, `V-${row}-${col}`, `V-${row}-${col + 2}`]
  : [`H-${row}-${col}`, `H-${row + 2}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`, `V-${row + 1}-${col}`, `V-${row + 1}-${col + 1}`]

const canFenceTwoSpacePasture = (state: GameState, player: PlayerState): boolean => {
  const farmyard = playerBoard({ ...state, players: [player] }, 0).farmyard
  const tiles = new Set(getFarmyardTilePositions(player).map(({ row, col }) => `${row}-${col}`))
  const existing = new Set(player.fenceSegments.map((segment) => segment.edge))
  const lockedKeys = collectLockedFarmTileKeys(player)
  const options = {
    segmentBounds: FENCE_POLICY.segmentBounds,
    newPastureBounds: FENCE_POLICY.newPastureBounds,
    pastureBounds: FENCE_POLICY.pastureBounds,
    costPolicy: { fence: { wood: 0 } },
    skipPayment: true,
    ordinaryFenceBuildLimit: Number.MAX_SAFE_INTEGER,
  }
  const fences = getOwnOrdinaryFenceReserveCount(player)
    + getCardFallbackFenceSupplies(player).reduce((sum, supply) => sum + supply.count, 0)
  const palisades = playerCanBuildPalisades(player, player)
  return getFarmyardTilePositions(player).some((tile) => [true, false].some((horizontal) => {
    const partner = horizontal ? `${tile.row}-${tile.col + 1}` : `${tile.row + 1}-${tile.col}`
    if (!tiles.has(partner)) return false
    const edges = dominoEdges(tile, horizontal).filter((edge) => !existing.has(edge))
    if (edges.length === 0) return false
    const needed = palisades ? edges.filter((edge) => !isFarmyardBorderEdge(player, edge)).length : edges.length
    return needed <= fences && farmyard.canBuildFence({ edges, freeFences: edges.length, options, lockedKeys }).ok
  }))
}

const canBuildOpenAirPasture = (player: PlayerState, state: GameState | undefined): boolean =>
  state !== undefined
  && getAvailableStableSupplyCount(state, player) >= STABLES_REMOVED
  && PaymentSolver.canAffordTypedFlatCost(player, { wood: FENCE_POLICY.costPolicy.fixedWood }, 'fencing', state)
  && canFenceTwoSpacePasture(state, player)

const cardImpl = {
  prerequisiteCheck: canBuildOpenAirPasture,
  effect: {
  id: CARD_ID,
  onBuy: (_state, _player) => ({
    type: 'seq' as const,
    children: [
      payLeaf({ cardId: CARD_ID, cost: { stable: STABLES_REMOVED } }),
      {
        type: 'leaf' as const,
        actionId: 'fence',
        expandFlow: true,
        sourceCard: CARD_ID,
        actionContext: FENCE_CONTEXT,
      },
    ],
  }),
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B149_OpenAirFarmer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Open Air Farmer",
    deck: "B",
    number: 149,
    category: "FARM_PLANNER",
    desc: ['When you play this card, you remove exactly 3 <STABLE> in your supply from play to build a pasture covering 2 farmyard spaces. You only need to pay a total of 2 <WOOD> for <FENCE>'],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const B149_OpenAirFarmer_impl = B149_OpenAirFarmer.impl
