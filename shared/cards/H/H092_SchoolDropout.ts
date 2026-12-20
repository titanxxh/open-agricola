import { defineOccupationCard } from '../card-source'

export const H092_SchoolDropout = defineOccupationCard({
  meta: {
    id: "H092_SchoolDropout",
    name: "School Dropout",
    deck: "H",
    number: 92,
    category: "ACTIONS_BOOSTER",
    desc: ["You can place Offspring, as Adults, in the same Round you get them. If you do, you may no longer use any action spaces on Round spaces 1 to 6 that Round."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
