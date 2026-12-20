import { defineMinorCard } from '../card-source'

export const H034_WoodenGable = defineMinorCard({
  meta: {
    id: "H034_WoodenGable",
    name: "Wooden Gable",
    deck: "H",
    number: 34,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if each Room in your Farmyard holds exactly 1 Person, you get 3 <SCORE>."],
    cost: { wood: 2 },
    extraVp: true,
    implemented: false,
  },
})
