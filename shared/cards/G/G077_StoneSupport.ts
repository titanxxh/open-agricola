import { defineMinorCard } from '../card-source'

export const G077_StoneSupport = defineMinorCard({
  meta: {
    id: "G077_StoneSupport",
    name: "Stone Support",
    deck: "G",
    number: 77,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You no longer need <CLAY> to renovate."],
    cost: { stone: 1 },
    implemented: false,
  },
})
