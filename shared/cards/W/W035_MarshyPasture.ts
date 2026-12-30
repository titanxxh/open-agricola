import { defineMinorCard } from '../card-source'

export const W035_MarshyPasture = defineMinorCard({
  meta: {
    id: "W035_MarshyPasture",
    name: "Marshy Pasture",
    deck: "W",
    number: 35,
    category: "FARM_PLANNER",
    desc: ["You can hold 1 Animal in each unused Farmyard space with access to water. (Those Animals still do not breed.)"],
    cost: { wood: 2 },
    vp: 1,
    requiresIrrigation: true,
    implemented: false,
  },
})
