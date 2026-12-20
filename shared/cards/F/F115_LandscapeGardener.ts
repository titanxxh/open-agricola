import { defineOccupationCard } from '../card-source'

export const F115_LandscapeGardener = defineOccupationCard({
  meta: {
    id: "F115_LandscapeGardener",
    name: "Landscape Gardener",
    deck: "F",
    number: 115,
    category: "CROP_PROVIDER",
    desc: ["You can plant on this card as though it were 2 <FIELD>, but it is considered 1 <FIELD>. When you play this card, you can immediately take a __Sow__ action."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
