import { defineMinorCard } from '../card-source'

export const W093_SolidSubstitute = defineMinorCard({
  meta: {
    id: "W093_SolidSubstitute",
    name: "Solid Substitute",
    deck: "W",
    number: 93,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Irrigation__ action space, you can pay any combination of <WOOD>, <REED>, or <STONE> to build Canals."],
    cost: {},
    vp: 1,
    requiresIrrigation: true,
    implemented: false,
  },
})
