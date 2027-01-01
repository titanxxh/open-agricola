import { defineMinorCard } from '../card-source'
import { buildFarmyardCardAnimalZone } from '../../domain/animal-zones'
import type { CardImpl } from '../registry'

const CARD_ID = 'W109_GuardSheep'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      for (const { row, col } of player.fruitTrees ?? []) {
        zones.push(buildFarmyardCardAnimalZone(CARD_ID, { capacity: 1, allowedAnimalType: 'sheep', farmPosition: { row, col } }))
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W109_GuardSheep = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Guard Sheep",
    deck: "W",
    number: 109,
    category: "FARM_PLANNER",
    desc: ["You can hold exactly 1 <SHEEP> in each Farmyard space with a Fruit Tree."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W109_GuardSheep_impl = W109_GuardSheep.impl
