import { defineMinorCard } from '../card-source'

export const H047_AnimalPen = defineMinorCard({
  meta: {
    id: "H047_AnimalPen",
    name: "Animal Pen",
    deck: "H",
    number: 47,
    category: "FOOD_PROVIDER",
    desc: ["Place 2 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    implemented: false,
  },
})
