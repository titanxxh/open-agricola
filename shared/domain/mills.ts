import type { Mill, PlayerState } from '../contract/types'
import { countTileWater } from './canals'

export const getMill = (player: Pick<PlayerState, 'mills'>, cardId: string): Mill | undefined =>
  player.mills?.find(mill => mill.cardId === cardId)

export const getMillLevel = (player: Pick<PlayerState, 'canals' | 'mills'>, cardId: string): number => {
  const mill = getMill(player, cardId)
  return mill ? countTileWater(player, mill) : 0
}
