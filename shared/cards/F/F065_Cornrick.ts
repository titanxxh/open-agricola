import { defineMinorCard } from '../card-source'

export const F065_Cornrick = defineMinorCard({
  meta: {
    id: "F065_Cornrick",
    name: "Cornrick",
    deck: "F",
    number: 65,
    category: "CROP_PROVIDER",
    desc: ["Place 1 <GRAIN> each on the spaces for Rounds 7 and 9. At the start of these Rounds, you get the <GRAIN>."],
    cost: { food: 1 },
    prerequisite: "1 Field",
    implemented: false,
  },
})
