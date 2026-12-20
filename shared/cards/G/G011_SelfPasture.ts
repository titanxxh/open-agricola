import { defineMinorCard } from '../card-source'

export const G011_SelfPasture = defineMinorCard({
  meta: {
    id: "G011_SelfPasture",
    name: "Self Pasture",
    deck: "G",
    number: 11,
    category: "FARM_PLANNER",
    desc: ["For each <SHEEP> on your Farm, this card can hold 1 <PIG> or 1 <CATTLE>. (This card can hold <PIG> and <CATTLE> at the same time.)"],
    cost: {},
    implemented: false,
  },
})
