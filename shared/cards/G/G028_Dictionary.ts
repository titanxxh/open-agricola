import { defineMinorCard } from '../card-source'

export const G028_Dictionary = defineMinorCard({
  meta: {
    id: "G028_Dictionary",
    name: "Dictionary",
    deck: "G",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["You can use the __Lessons__ action space even if it is occupied. During scoring, if you have 7 Occupations in play, you get 1 <SCORE>."],
    altCosts: [{ wood: 1 }, { reed: 1 }],
    extraVp: true,
    implemented: false,
  },
})
