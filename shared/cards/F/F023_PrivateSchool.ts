import { defineMinorCard } from '../card-source'

export const F023_PrivateSchool = defineMinorCard({
  meta: {
    id: "F023_PrivateSchool",
    name: "Private School",
    deck: "F",
    number: 23,
    category: "ACTIONS_BOOSTER",
    desc: ["This card is a __Lessons__ action space for all. A player who uses it must pay you 1 <FOOD> as the Occupation cost. You pay nothing to use it."],
    altCosts: [{ wood: 3 }, { clay: 3 }],
    vp: 1,
    implemented: false,
  },
})
