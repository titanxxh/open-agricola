import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G060_ShepherdsKitchen'

const cardImpl = {} satisfies CardImpl

export const G060_ShepherdsKitchen = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Shepherd’s Kitchen",
    deck: "G",
    number: 60,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<SHEEP> <ARROW> 2 <FOOD>",
    ],
    cost: { clay: 1 },
    vp: 1,
    prerequisite: "1 Sheep",
    isCookery: true,
    exchanges: [
      { from: { sheep: 1 }, to: { food: 2 }, triggers: ['anytime'] },
    ],
  },
  impl: cardImpl,
})

export const G060_ShepherdsKitchen_impl = G060_ShepherdsKitchen.impl
