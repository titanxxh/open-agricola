import { defineMinorCard } from '../card-source'

export const F007_WildGame = defineMinorCard({
  meta: {
    id: "F007_WildGame",
    name: "Wild Game",
    deck: "F",
    number: 7,
    category: "FOOD_PROVIDER",
    desc: ["You immediately get 5 <FOOD>. (Effectively, you are exchanging 1 <PIG> for 5 <FOOD>.)"],
    cost: { boar: 1 },
    passing: true,
    implemented: false,
  },
})
