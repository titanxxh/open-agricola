import { defineMinorCard } from '../card-source'

export const H004_BuildingMaterial = defineMinorCard({
  meta: {
    id: "H004_BuildingMaterial",
    name: "Building Material",
    deck: "H",
    number: 4,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get your choice of 1 <WOOD> or 1 <CLAY>."],
    cost: {},
    passing: true,
    implemented: false,
  },
})
