import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F060_StoneKitchen'

const cardImpl = {} satisfies CardImpl

export const F060_StoneKitchen = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Stone Kitchen",
    deck: "F",
    number: 60,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<VEGETABLE> <ARROW> 4 <FOOD>   <PIG> <ARROW> 3 <FOOD>",
      "<SHEEP> <ARROW> 2 <FOOD>   <CATTLE> <ARROW> 4 <FOOD>",
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW> 3 <FOOD>",
    ],
    cost: { stone: 3 },
    vp: 2,
    isBaking: true,
    isCookery: true,
    exchanges: [
      { from: { vegetable: 1 }, to: { food: 4 }, triggers: ['anytime'] },
      { from: { boar: 1 }, to: { food: 3 }, triggers: ['anytime'] },
      { from: { sheep: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { cattle: 1 }, to: { food: 4 }, triggers: ['anytime'] },
      { from: { grain: 1 }, to: { food: 3 }, triggers: ['bake-bread'] },
    ],
  },
  impl: cardImpl,
})

export const F060_StoneKitchen_impl = F060_StoneKitchen.impl
