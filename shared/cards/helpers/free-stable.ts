import { validateStableSelection } from '../../domain/farmyard'
import { getFarmyardTilePositions } from '../../domain/farmyard-geometry'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { collectLockedFarmTileKeys } from '../card-effects'
import type { PrerequisiteHandler } from '../registry'

export const canBuildFreeStable: PrerequisiteHandler = (player, state) => {
  if (!state || getAvailableStableSupplyCount(state, player) === 0) return false
  const lockedKeys = collectLockedFarmTileKeys(player)
  return getFarmyardTilePositions(player).some(tile => validateStableSelection(player, [tile], lockedKeys).ok)
}
