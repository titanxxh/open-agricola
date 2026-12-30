import { defineMinorCard } from '../card-source'

export const W084_VillageFair = defineMinorCard({
  meta: {
    id: "W084_VillageFair",
    name: "Village Fair",
    deck: "W",
    number: 84,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, you can immediately turn exactly 1 <SHEEP>/<PIG>/<CATTLE> into <FOOD>. If you do, you get 1/2/3 Guest tokens and 3/2/1 <SCORE>."],
    cost: { cider: 3 },
    extraVp: true,
    prerequisite: "Cooking Major Improvement",
    requiresIrrigation: true,
    implemented: false,
  },
})
