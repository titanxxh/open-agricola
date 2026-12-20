import { defineMinorCard } from '../card-source'

export const H024_ImpossibleCrate = defineMinorCard({
  meta: {
    id: "H024_ImpossibleCrate",
    name: "Impossible Crate",
    deck: "H",
    number: 24,
    category: "ACTIONS_BOOSTER",
    desc: ["Place 12 <FENCE> from your supply on the Round space 3 Rounds from now. Only at the start of that Round, you get them back and an immediate __Build Fences__ action."],
    cost: { wood: 2 },
    vp: 2,
    prerequisite: "12 Fences left in your supply",
    implemented: false,
  },
})
