import { defineOccupationCard } from '../card-source'

export const H160_Strategist = defineOccupationCard({
  meta: {
    id: "H160_Strategist",
    name: "Strategist",
    deck: "H",
    number: 160,
    category: "CROP_PROVIDER",
    desc: ["At the end of each Work Phase, if you occupy both Round spaces 2 and 5, or 3 and 6, or 4 and 7, you get 2 <GRAIN> and 1 <FOOD> (at most once per Round)."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
