import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H140_Potter'

const cardImpl = {} satisfies CardImpl

export const H140_Potter = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Potter",
    deck: "H",
    number: 140,
    category: "FOOD_PROVIDER",
    desc: ["Each Harvest, you can use this card to turn exactly 1 <CLAY> into 2 <FOOD>. For other cards, it is considered a Pottery Major Improvement."],
    cost: {},
    players: "3+",
    potteryIdentity: true,
    alsoCountsAs: ['major'],
    exchanges: [{ from: { clay: 1 }, to: { food: 2 }, max: 1, triggers: ['harvest'] }],
  },
  impl: cardImpl,
})

export const H140_Potter_impl = H140_Potter.impl
