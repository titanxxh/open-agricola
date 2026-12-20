import { defineMinorCard } from '../card-source'

export const F029_Birthstone = defineMinorCard({
  meta: {
    id: "F029_Birthstone",
    name: "Birthstone",
    deck: "F",
    number: 29,
    category: "POINTS_PROVIDER",
    desc: ["Each time you grow your Family, you can pay 1 <STONE> for 1 <SCORE>, even retroactively for all People that you gained this Round."],
    cost: {},
    extraVp: true,
    implemented: false,
  },
})
