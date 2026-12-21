import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H061_SimpleFireplace'

const cardImpl = {} satisfies CardImpl

export const H061_SimpleFireplace = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Simple Fireplace",
    deck: "H",
    number: 61,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<VEGETABLE> <ARROW> 2 <FOOD>   <PIG> <ARROW> 2 <FOOD>",
      "<SHEEP> <ARROW> 1 <FOOD>   <CATTLE> <ARROW> 3 <FOOD>",
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW> 2 <FOOD>",
    ],
    cost: { clay: 1 },
    vp: 1,
    isBaking: true,
    isCookery: true,
    exchanges: [
      { from: { vegetable: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { boar: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { sheep: 1 }, to: { food: 1 }, triggers: ['anytime'] },
      { from: { cattle: 1 }, to: { food: 3 }, triggers: ['anytime'] },
      { from: { grain: 1 }, to: { food: 2 }, triggers: ['bake-bread'] },
    ],
  },
  impl: cardImpl,
})

export const H061_SimpleFireplace_impl = H061_SimpleFireplace.impl
