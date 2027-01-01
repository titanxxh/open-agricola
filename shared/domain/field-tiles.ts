import { getCardFieldTileRules } from '../cards/card-rule-contributions'
import type { FarmTilePosition, PlayerState } from '../contract/types'
import { countTileWater, hasWaterForSowing } from './canals'
import { positionKey } from './farmyard-geometry'

const neighboursOf = ({ row, col }: FarmTilePosition): FarmTilePosition[] =>
  [{ row: row - 1, col }, { row: row + 1, col }, { row, col: col - 1 }, { row, col: col + 1 }]

export const isBesideFieldTile = (fields: readonly FarmTilePosition[], tile: FarmTilePosition): boolean => {
  const keys = new Set(fields.map(positionKey))
  return neighboursOf(tile).some(neighbour => keys.has(positionKey(neighbour)))
}

export const canAddFieldTile = (player: PlayerState, tile: FarmTilePosition): boolean =>
  player.fields.length === 0
  || isBesideFieldTile(player.fields, tile)
  || (countTileWater(player, tile) > 0 && getCardFieldTileRules(player).wateredTilesStandAlone)

export const canSowFieldTile = (player: PlayerState, tile: FarmTilePosition): boolean =>
  hasWaterForSowing(player, tile) || getCardFieldTileRules(player).dryTilesSowable

export const countFieldTileGroups = (fields: readonly FarmTilePosition[]): number => {
  const left = new Map(fields.map(tile => [positionKey(tile), tile]))
  let groups = 0
  while (left.size > 0) {
    groups += 1
    const group = [left.values().next().value!]
    for (const tile of group) {
      left.delete(positionKey(tile))
      for (const neighbour of neighboursOf(tile)) {
        const next = left.get(positionKey(neighbour))
        if (!next) continue
        left.delete(positionKey(next))
        group.push(next)
      }
    }
  }
  return groups
}
