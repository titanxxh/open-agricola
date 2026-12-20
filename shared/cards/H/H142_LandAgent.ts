import { defineOccupationCard } from '../card-source'

export const H142_LandAgent = defineOccupationCard({
  meta: {
    id: "H142_LandAgent",
    name: "Land Agent",
    deck: "H",
    number: 142,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <VEGETABLE>. Each time you use the __Vegetable Seeds__ action space, you also get 1 <GRAIN>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
