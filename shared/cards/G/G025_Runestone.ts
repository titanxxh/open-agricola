import { defineMinorCard } from '../card-source'

export const G025_Runestone = defineMinorCard({
  meta: {
    id: "G025_Runestone",
    name: "Runestone",
    deck: "G",
    number: 25,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of Rounds 10 and 12, you can carry out the Field Phase and Breeding Phase of the Harvest for your Farm only. This does not count as a Harvest."],
    cost: { stone: 2 },
    vp: 1,
    implemented: false,
  },
})
