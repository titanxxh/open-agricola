import { defineOccupationCard } from '../card-source'
import { getFarmyardTilePositions, positionKey } from '../../domain/farm'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'
import { buildFarmyardCardAnimalZone } from '../../domain/animal-zones'
import { canBuildFreeStable } from '../helpers/free-stable'

const CARD_ID = 'H148_SheepHerder'

export const H148_SheepHerder = defineOccupationCard({
  meta: {
    id: "H148_SheepHerder",
    name: "Sheep Herder",
    deck: "H",
    number: 148,
    category: "FARM_PLANNER",
    desc: ["You can immediately build exactly 1 <STABLE> without paying <WOOD>. You can keep up to 2 <SHEEP> in exactly 1 unused Farmyard space. (The space still counts as unused.)"],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: (state, player) =>
        canBuildFreeStable(player, state)
          ? {
              type: 'leaf',
              actionId: 'stables',
              optional: true,
              sourceCard: CARD_ID,
              actionContext: { max: 1, exactCost: {} },
            }
          : undefined,
      onComputeAnimalZones: (player, zones) => {
        const used = getUsedFarmyardTileKeys(player)
        for (const tile of getFarmyardTilePositions(player))
          if (!used.has(positionKey(tile)))
            zones.push({
              ...buildFarmyardCardAnimalZone(CARD_ID, { capacity: 2, farmPosition: tile, allowedAnimalType: 'sheep' }),
              countsFarmyardSpaceAsUnused: true,
              occupiedZoneLimit: 1,
            })
      },
    },
  },
})
