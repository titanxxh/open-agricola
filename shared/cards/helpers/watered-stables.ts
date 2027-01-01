import type { PlayerState } from '../../contract/types'
import { countTileWater } from '../../domain/canals'
import { getLooseStableKeys } from '../../domain/animal-zones'
import { parsePositionKey } from '../../domain/farm'

export const getWateredStables = (player: PlayerState): { zoneId: string; water: number }[] =>
  getLooseStableKeys(player).flatMap(key => {
    const tile = parsePositionKey(key)
    const water = tile ? countTileWater(player, tile) : 0
    return water > 0 ? [{ zoneId: `stable:${key}`, water }] : []
  })
