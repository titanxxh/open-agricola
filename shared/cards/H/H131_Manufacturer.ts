import { defineOccupationCard } from '../card-source'

export const H131_Manufacturer = defineOccupationCard({
  meta: {
    id: "H131_Manufacturer",
    name: "Manufacturer",
    deck: "H",
    number: 131,
    category: "ACTIONS_BOOSTER",
    desc: ["Once you live in a <CLAY> or Stone House, each Craft Building costs you 2 Building Resources of your choice less and you can build them via __Minor Improvement__ actions."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
