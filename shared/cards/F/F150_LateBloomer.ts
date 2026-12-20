import { defineOccupationCard } from '../card-source'

export const F150_LateBloomer = defineOccupationCard({
  meta: {
    id: "F150_LateBloomer",
    name: "Late Bloomer",
    deck: "F",
    number: 150,
    category: "ACTIONS_BOOSTER",
    desc: ["During the Work Phase, if only you have the fewest People, you can immediately take a __Family Growth with Room Only__ action and move the Newborn to your House as an Adult."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
