import { defineMinorCard } from '../card-source'

export const G033_CandyRoom = defineMinorCard({
  meta: {
    id: "G033_CandyRoom",
    name: "Candy Room",
    deck: "G",
    number: 33,
    category: "POINTS_PROVIDER",
    desc: ["Each time you get <FOOD> from an action space, you also get 1 <SCORE>."],
    cost: { food: 1 },
    extraVp: true,
    prerequisite: "Stone House",
    implemented: false,
  },
})
