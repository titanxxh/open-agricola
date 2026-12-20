import { defineOccupationCard } from '../card-source'

export const F093_ForestFarmer = defineOccupationCard({
  meta: {
    id: "F093_ForestFarmer",
    name: "Forest Farmer",
    deck: "F",
    number: 93,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each of at most 3 Work Phases, you can pay 1 <WOOD> to use an unoccupied action space with your Person on the __Farmland__ or __Cultivation__ action space."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
