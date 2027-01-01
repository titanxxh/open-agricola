import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W080_FeastOven'

const cardImpl = {} satisfies CardImpl

export const W080_FeastOven = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Feast Oven",
    deck: "W",
    number: 80,
    category: "FOOD_PROVIDER",
    desc: ["<FRUIT> <ARROW> 2 <FOOD>   <FRUIT> & <PIG> <ARROW> 5 <FOOD>", "<FRUIT> & <SHEEP> <ARROW> 5 <FOOD>   <FRUIT> & <CATTLE> <ARROW> 6 <FOOD>", "__Bake Bread__ action:", "<FRUIT> & <GRAIN> <ARROW> 6 <FOOD>"],
    cost: {
      fee: { clay: 3 },
      cards: { type: "Major", list: ["Major_Fireplace1", "Major_Fireplace2"] },
    },
    vp: 1,
    alsoCountsAs: ["major"],
    isCookery: true,
    isBaking: true,
    ovenIdentity: true,
    requiresIrrigation: true,
    exchanges: [
      { from: { fruit: 1 }, to: { food: 2 }, triggers: ['anytime'] },
      { from: { fruit: 1, boar: 1 }, to: { food: 5 }, triggers: ['anytime'] },
      { from: { fruit: 1, sheep: 1 }, to: { food: 5 }, triggers: ['anytime'] },
      { from: { fruit: 1, cattle: 1 }, to: { food: 6 }, triggers: ['anytime'] },
      { from: { fruit: 1, grain: 1 }, to: { food: 6 }, triggers: ['bake-bread'] },
    ],
  },
  impl: cardImpl,
})

export const W080_FeastOven_impl = W080_FeastOven.impl
