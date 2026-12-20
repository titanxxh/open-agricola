import { defineOccupationCard } from '../card-source'

export const H141_HarvestHelper = defineOccupationCard({
  meta: {
    id: "H141_HarvestHelper",
    name: "Harvest Helper",
    deck: "H",
    number: 141,
    category: "CROP_PROVIDER",
    desc: ["At the start of each regular Feeding Phase, you can move 1 <GRAIN> from another player's <FIELD> to your supply. As compensation, they get 2 <FOOD> from the general supply."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
