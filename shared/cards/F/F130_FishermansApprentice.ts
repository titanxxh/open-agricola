import { defineOccupationCard } from '../card-source'

export const F130_FishermansApprentice = defineOccupationCard({
  meta: {
    id: "F130_FishermansApprentice",
    name: "Fisherman's Apprentice",
    deck: "F",
    number: 130,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time another player uses the __Fishing__ accumulation space, you can pay them 1 <FOOD> to immediately play an Occupation without paying an Occupation cost."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
