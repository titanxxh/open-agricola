import { defineMinorCard } from '../card-source'

export const G081_PumpkinPatch = defineMinorCard({
  meta: {
    id: "G081_PumpkinPatch",
    name: "Pumpkin Patch",
    deck: "G",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Major Improvements cost you 1 Building Resource of your choice less."],
    cost: {},
    vp: 1,
    prerequisite: "1 Vegetable Field",
    implemented: false,
  },
})
