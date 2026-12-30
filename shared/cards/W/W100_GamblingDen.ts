import { defineMinorCard } from '../card-source'

export const W100_GamblingDen = defineMinorCard({
  meta: {
    id: "W100_GamblingDen",
    name: "Gambling Den",
    deck: "W",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each Work Phase, you can pay 1 <FOOD> to reveal and discard the top card of the W deck. If it has <FRUIT>, <CIDER>, or <FOOD> in its cost, place it under this card. During scoring, you get 1 <SCORE> for each card underneath this one."],
    cost: { wood: 1, stone: 1 },
    vp: 1,
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
