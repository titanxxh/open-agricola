import { defineOccupationCard } from '../card-source'

export const H143_StoneAcquisitor = defineOccupationCard({
  meta: {
    id: "H143_StoneAcquisitor",
    name: "Stone Acquisitor",
    deck: "H",
    number: 143,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time another player pays at least 1 <STONE> for a Major or Minor Improvement, you can get 1 <STONE> for 1 <FOOD>. In a 3-player game, that <STONE> costs you nothing."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
