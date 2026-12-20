import { defineOccupationCard } from '../card-source'

export const H154_WoodcarvingArtist = defineOccupationCard({
  meta: {
    id: "H154_WoodcarvingArtist",
    name: "Woodcarving Artist",
    deck: "H",
    number: 154,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use the __Traveling Players__ accumulation space, you can also buy up to 1 <GRAIN>, 1 <REED>, and 1 <SCORE> for 1 <WOOD> each."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: false,
  },
})
