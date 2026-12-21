import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F063_Steamer'

const cardImpl = {} satisfies CardImpl

export const F063_Steamer = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Steamer",
    deck: "F",
    number: 63,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<GRAIN> & <VEGETABLE> <ARROW> 5 <FOOD>   <GRAIN> & <PIG> <ARROW> 5 <FOOD>",
      "<GRAIN> & <SHEEP> <ARROW> 4 <FOOD>   <GRAIN> & <CATTLE> <ARROW> 6 <FOOD>",
    ],
    cost: { wood: 1 },
    isCookery: true,
    exchanges: [
      { from: { grain: 1, vegetable: 1 }, to: { food: 5 }, triggers: ['anytime'] },
      { from: { grain: 1, boar: 1 }, to: { food: 5 }, triggers: ['anytime'] },
      { from: { grain: 1, sheep: 1 }, to: { food: 4 }, triggers: ['anytime'] },
      { from: { grain: 1, cattle: 1 }, to: { food: 6 }, triggers: ['anytime'] },
    ],
  },
  impl: cardImpl,
})

export const F063_Steamer_impl = F063_Steamer.impl
