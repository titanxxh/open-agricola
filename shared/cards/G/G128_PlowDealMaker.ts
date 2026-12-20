import { defineOccupationCard } from '../card-source'

export const G128_PlowDealMaker = defineOccupationCard({
  meta: {
    id: "G128_PlowDealMaker",
    name: "Plow Deal Maker",
    deck: "G",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["Each time another player uses the __Farmland__ action space, you can pay that player 2 <FOOD> to also plow 1 <FIELD>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
