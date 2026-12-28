import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow, FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { playerBoard } from '../../domain'
import { getCurrentAnimalZoneCapacity } from '../../domain/animal-zones'
import { positionKey } from '../../domain/farm'

const CARD_ID = 'G089_BarnMaster'

const freeTilesOfFullPastures = (state: GameState, player: PlayerState): FarmTilePosition[][] => {
  const idx = state.players.findIndex(entry => entry.id === player.id)
  if (idx < 0) return []
  const stableKeys = new Set(player.stableTiles.map(positionKey))
  return playerBoard(state, idx).animals.zones()
    .flatMap(zone => zone.zoneType === 'pasture' && zone.pastureIndex !== undefined
      && zone.capacity > 0 && (zone.animalCount ?? 0) >= getCurrentAnimalZoneCapacity(zone)
      ? [(player.pastures[zone.pastureIndex]?.tiles ?? [])
        .filter(tile => !stableKeys.has(positionKey(tile)))
        .map(({ row, col }) => ({ row, col }))]
      : [])
    .filter(tiles => tiles.length > 0)
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const stables = freeTilesOfFullPastures(state, player).map((allowedTiles): ActionFlow => ({
        type: 'leaf', actionId: 'stables', sourceCard: CARD_ID, optional: true,
        actionContext: { max: 1, exactCost: {}, allowedTiles, autoResolveSingleSelection: true },
      }))
      return stables.length > 1 ? { type: 'seq', children: stables } : stables[0]
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G089_BarnMaster = defineOccupationCard({
  meta: {
    id: "G089_BarnMaster",
    name: "Barn Master",
    deck: "G",
    number: 89,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately build 1 <STABLE> at no cost in each Pasture that is currently holding the maximum number of Animals that it can."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
