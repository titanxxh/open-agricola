import { defineOccupationCard } from '../card-source'

export const H118_LandscapeArchitect = defineOccupationCard({
  meta: {
    id: "H118_LandscapeArchitect",
    name: "Landscape Architect",
    deck: "H",
    number: 118,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you take an unconditional __Sow__ action, you can plant <WOOD> on up to 3 unused Farmyard spaces as you would <GRAIN>. Spaces with planted <WOOD> are considered used."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
