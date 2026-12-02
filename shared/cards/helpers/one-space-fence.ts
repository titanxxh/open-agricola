import type { FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { getFarmyardTilePositions, isFarmyardBorderEdge } from '../../domain/farmyard-geometry'
import { playerBoard } from '../../domain/player-board'
import { getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { getCardFallbackFenceSupplies } from '../card-rule-contributions'
import { collectLockedFarmTileKeys } from '../card-effects'
import { playerCanBuildPalisades } from './card-type'

/** `fencePolicy` of a free fence that builds exactly one new one-space pasture; normal fencing rules and the fence supply still apply. */
export const ONE_SPACE_FREE_FENCE_POLICY = {
  segmentBounds: { total: { min: 1, max: 4 } },
  newPastureBounds: { count: { min: 1, max: 1 }, totalSize: { min: 1, max: 1 } },
  costPolicy: { fence: { wood: 0 } },
}

const spaceEdges = ({ row, col }: FarmTilePosition) =>
  [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]

/**
 * Admission for a card that grants that fence on play (`CWM099_PigWallow`, `B002_MiniPasture`): some space
 * closes into a new pasture under the fence rules and locked tiles, with enough fence pieces. Fences a card
 * holds count only when the card offers them to own fence builds (`fallbackFenceSupply`), and a player who
 * can build palisades needs no fence on the farmyard border. Whether the palisades' wood can be paid stays
 * undecided: a play that turns out to have no plan blocks the fence step until undo. It needs no action hooks, so
 * `prerequisiteCheck` can call it on every menu.
 */
export const canFenceOneNewSpace = (state: GameState, player: PlayerState): boolean => {
  const farmyard = playerBoard({ ...state, players: [player] }, 0).farmyard
  const existing = new Set(player.fenceSegments.map((segment) => segment.edge))
  const lockedKeys = collectLockedFarmTileKeys(player)
  // Geometry alone: the piece count is checked separately, over every source of pieces.
  const geometry = { ...ONE_SPACE_FREE_FENCE_POLICY, skipPayment: true, ordinaryFenceBuildLimit: Number.MAX_SAFE_INTEGER }
  const fences = getOwnOrdinaryFenceReserveCount(player)
    + getCardFallbackFenceSupplies(player).reduce((sum, supply) => sum + supply.count, 0)
  const palisades = playerCanBuildPalisades(player, player)
  return getFarmyardTilePositions(player).some((tile) => {
    const edges = spaceEdges(tile).filter((edge) => !existing.has(edge))
    if (edges.length === 0) return false
    const needed = palisades ? edges.filter((edge) => !isFarmyardBorderEdge(player, edge)).length : edges.length
    return needed <= fences && farmyard.canBuildFence({ edges, freeFences: edges.length, options: geometry, lockedKeys }).ok
  })
}
