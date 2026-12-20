import { defineMinorCard } from '../card-source'

export const H031_TamePony = defineMinorCard({
  meta: {
    id: "H031_TamePony",
    name: "Tame Pony",
    deck: "H",
    number: 31,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you score negative <SCORE> for at least one type of Animal, you get 2 <SCORE>. (You still get the negative <SCORE> for the missing Animal types.)"],
    cost: {},
    extraVp: true,
    implemented: false,
  },
})
