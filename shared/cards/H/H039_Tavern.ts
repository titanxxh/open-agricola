import { defineMinorCard } from '../card-source'

export const H039_Tavern = defineMinorCard({
  meta: {
    id: "H039_Tavern",
    name: "Tavern",
    deck: "H",
    number: 39,
    category: "POINTS_PROVIDER",
    desc: ["This card is an action space for all. A player who uses it gets 3 <FOOD>. If you use it, you get your choice of 3 <FOOD> or 2 <SCORE>."],
    cost: { wood: 2, stone: 1 },
    vp: 2,
    extraVp: true,
    implemented: false,
  },
})
