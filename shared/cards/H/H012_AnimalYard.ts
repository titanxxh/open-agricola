import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H012_AnimalYard'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (_player, zones) => {
      zones.push({
        id: `card:${CARD_ID}`,
        zoneType: 'card',
        cardId: CARD_ID,
        capacity: 2,
        animalType: null,
        animalCount: 0,
        allowedAnimalType: null,
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H012_AnimalYard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Animal Yard",
    deck: "H",
    number: 12,
    category: "FARM_PLANNER",
    desc: ["This card can hold up to 2 Animals of the same or of different types."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    animalHolder: true,
  },
  impl: cardImpl,
})

export const H012_AnimalYard_impl = H012_AnimalYard.impl
