import type { FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { getFarmyardTilePositions } from '../../domain/farmyard-geometry'
import { playerBoard } from '../../domain/player-board'
import { getOwnOrdinaryFenceBuildLimit, getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { collectLockedFarmTileKeys } from '../card-effects'

/** `fencePolicy` of a free fence that builds exactly one new one-space pasture; normal fencing rules and the fence supply still apply. */
export const ONE_SPACE_FREE_FENCE_POLICY = {
  segmentBounds: { total: { min: 1, max: 4 } },
  newPastureBounds: { count: { min: 1, max: 1 }, totalSize: { min: 1, max: 1 } },
  costPolicy: { fence: { wood: 0 } },
}

const spaceEdges = ({ row, col }: FarmTilePosition) =>
  [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]

/**
 * Whether some farmyard space can become a new one-space pasture under the fence rules, locked tiles
 * and the fence supply. It needs no action hooks, so a card's `prerequisiteCheck` can use it for
 * Admission (`CWM099_PigWallow`, `B002_MiniPasture`).
 */
export const canFenceOneNewSpace = (state: GameState, player: PlayerState): boolean => {
  const farmyard = playerBoard({ ...state, players: [player] }, 0).farmyard
  const existing = new Set(player.fenceSegments.map((segment) => segment.edge))
  const lockedKeys = collectLockedFarmTileKeys(player)
  const options = {
    ...ONE_SPACE_FREE_FENCE_POLICY,
    skipPayment: true,
    ordinaryFenceBuildLimit: getOwnOrdinaryFenceBuildLimit(player),
    availableOrdinaryFenceTokens: getOwnOrdinaryFenceReserveCount(player),
  }
  return getFarmyardTilePositions(player).some((tile) => {
    const edges = spaceEdges(tile).filter((edge) => !existing.has(edge))
    return edges.length > 0 && farmyard.canBuildFence({ edges, freeFences: edges.length, options, lockedKeys }).ok
  })
}
