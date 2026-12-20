import { defineMinorCard } from '../card-source'

export const H011_ShepherdsPipe = defineMinorCard({
  meta: {
    id: "H011_ShepherdsPipe",
    name: "Shepherd’s Pipe",
    deck: "H",
    number: 11,
    category: "FARM_PLANNER",
    desc: ["You can hold up to 2 additional <SHEEP> in each Pasture containing <SHEEP> (with or without a <STABLE>). You can keep up to 2 <SHEEP> in each unfenced <STABLE>."],
    cost: {},
    prerequisite: "1 Sheep",
    implemented: false,
  },
})
