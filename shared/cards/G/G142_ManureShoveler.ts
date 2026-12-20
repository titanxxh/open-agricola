import { defineOccupationCard } from '../card-source'

export const G142_ManureShoveler = defineOccupationCard({
  meta: {
    id: "G142_ManureShoveler",
    name: "Manure Shoveler",
    deck: "G",
    number: 142,
    category: "CROP_PROVIDER",
    desc: ["Each time before you take a __Sow__ action, if there are at least 2/4/6 Animals on your Farm, you get 1 <GRAIN>/1 <VEGETABLE>/both 1 <GRAIN> and 1 <VEGETABLE>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
