import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F012_KidsCorner'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (_, zones) => {
      zones.push({
        id: `card:${CARD_ID}`, zoneType: 'card', cardId: CARD_ID, houseAnimalZone: true,
        capacity: 1, animalType: null, animalCount: 0, allowedAnimalType: null,
      })
    },
  },
} satisfies CardImpl

export const F012_KidsCorner = defineMinorCard({
  meta: {
    id: "F012_KidsCorner",
    name: "Kid's Corner",
    deck: "F",
    number: 12,
    category: "FARM_PLANNER",
    desc: ["Your House can hold 1 additional Animal. You can keep different types of Animals in your House."],
    cost: { reed: 1 },
    vp: 1,
    implemented: true,
  },
  impl: cardImpl,
})
