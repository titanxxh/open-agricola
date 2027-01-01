import { defineMinorCard } from '../card-source'
import { makeCardFieldImpl } from '../helpers/card-field'

const CARD_ID = 'W034_Floodplain'

const cardImpl = makeCardFieldImpl(CARD_ID, { allowedCrops: ['grain', 'vegetable'], capacity: 1 }, { water: 2 })

export const W034_Floodplain = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Floodplain",
    deck: "W",
    number: 34,
    category: "FARM_PLANNER",
    desc: ["This card is a <FIELD>. When you sow in it, also place 2 <FOOD> in it as if it were next to 2 Canals."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
    isField: true,
    cardField: { allowedCrops: ['grain', 'vegetable'], capacity: 1 },
  },
  presentation: { cardFields: true, counters: ['food'] },
  impl: cardImpl,
})

export const W034_Floodplain_impl = W034_Floodplain.impl
