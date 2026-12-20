import { defineMinorCard } from '../card-source'

export const G031_ScorchedEarth = defineMinorCard({
  meta: {
    id: "G031_ScorchedEarth",
    name: "Scorched Earth",
    deck: "G",
    number: 31,
    category: "POINTS_PROVIDER",
    desc: ["Each time you build <FENCE>, you must pay 2 <FOOD> for each new Pasture that you create."],
    cost: {},
    vp: 4,
    prerequisite: "Play in Round 3 or before",
    implemented: false,
  },
})
