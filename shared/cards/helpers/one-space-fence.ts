import type { GameState, PlayerState } from '../../contract/types'
import type { FenceValidationOptions } from '../../domain/farmyard'
import { getFarmyardTilePositions, isFarmyardBorderEdge } from '../../domain/farmyard-geometry'
import { getEnclosingEdges, getPhysicalEnclosingEdges } from '../../domain/farmyard-regions'
import { playerBoard } from '../../domain/player-board'
import { getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { getCardFallbackFenceSupplies } from '../card-rule-contributions'
import { collectLockedFarmTileKeys } from '../card-effects'
import { playerCanBuildPalisades } from './card-type'

export const ONE_SPACE_FREE_FENCE_POLICY = {
  segmentBounds: { total: { min: 1, max: 4 } },
  newPastureBounds: { count: { min: 1, max: 1 }, totalSize: { min: 1, max: 1 } },
  costPolicy: { fence: { wood: 0 } },
}

export const canFenceOneNewSpace = (
  state: GameState,
  player: PlayerState,
  policy: FenceValidationOptions = ONE_SPACE_FREE_FENCE_POLICY,
): boolean => {
  const farmyard = playerBoard({ ...state, players: [player] }, 0).farmyard
  const existing = new Set(player.fenceSegments.map((segment) => segment.edge))
  const lockedKeys = collectLockedFarmTileKeys(player)
  const geometry = { ...policy, skipPayment: true, ordinaryFenceBuildLimit: Number.MAX_SAFE_INTEGER }
  const fences = getOwnOrdinaryFenceReserveCount(player)
    + getCardFallbackFenceSupplies(player).reduce((sum, supply) => sum + supply.count, 0)
  const palisades = (!policy.allowedSegmentTypes || policy.allowedSegmentTypes.includes('palisade'))
    && playerCanBuildPalisades(player)
  const candidates = policy.allowedNewRegionTiles ?? getFarmyardTilePositions(player)
  const minimum = Math.max(policy.segmentBounds?.total?.min ?? 1, policy.segmentBounds?.fence?.min ?? 0)
  return candidates.some((tile) => {
    const edges = getEnclosingEdges([tile], player).filter((edge) => !existing.has(edge))
    if (edges.length < minimum) {
      const optional = getPhysicalEnclosingEdges([tile]).filter((edge) => !existing.has(edge) && !edges.includes(edge))
      edges.push(...optional.slice(0, minimum - edges.length))
    }
    if (edges.length === 0) return false
    const needed = palisades ? edges.filter((edge) => !isFarmyardBorderEdge(player, edge)).length : edges.length
    return needed <= fences && farmyard.canBuildFence({ edges, freeFences: edges.length, options: geometry, lockedKeys }).ok
  })
}
