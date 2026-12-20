import { defineOccupationCard } from '../card-source'

export const H086_PigFriend = defineOccupationCard({
  meta: {
    id: "H086_PigFriend",
    name: "Pig Friend",
    deck: "H",
    number: 86,
    category: "FARM_PLANNER",
    desc: ["You immediately get 1 <WOOD> and 1 <GRAIN>. You can keep 2/3/4 <PIG> in each Field containing 1/2/3 <GRAIN>. You may not harvest Fields that contain <PIG>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
