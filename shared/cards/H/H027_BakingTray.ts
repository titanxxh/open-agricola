import { defineMinorCard } from '../card-source'

export const H027_BakingTray = defineMinorCard({
  meta: {
    id: "H027_BakingTray",
    name: "Baking Tray",
    deck: "H",
    number: 27,
    category: "ACTIONS_BOOSTER",
    desc: ["You can build all Ovens by taking __Minor Improvement__ actions and they each cost you 1 Building Resource of your choice less."],
    cost: { wood: 1 },
    implemented: false,
  },
})
