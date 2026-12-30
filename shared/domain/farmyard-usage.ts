import type { PlayerState } from '../contract/types'
import { collectCardLockedFarmTileKeys, collectLockedFarmTileKeys } from '../cards/card-effects'
import { getUnusedFarmyardTilePositions } from './farmyard-usage-core'

export const getUsableFarmyardTilePositions = (player: PlayerState, options?: { allowNonFieldCrops?: boolean }) =>
  getUnusedFarmyardTilePositions(player, options?.allowNonFieldCrops
    ? collectCardLockedFarmTileKeys(player)
    : collectLockedFarmTileKeys(player))

export {
  countUnusedFarmyardSpaces,
  getPastureTileKeys,
  getUsedFarmyardTileKeys,
  getNewlyUsedFarmyardTiles,
  getNewlyEnclosedPastureTiles,
  hasNoUnusedFarmyardSpaces,
} from './farmyard-usage-core'
