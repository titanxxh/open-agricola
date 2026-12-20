import { defineMinorCard } from '../card-source'

export const H016_CarpentersBrace = defineMinorCard({
  meta: {
    id: "H016_CarpentersBrace",
    name: "Carpenter's Brace",
    deck: "H",
    number: 16,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you use a <STONE> accumulation space, you can take a __Build Fences__ action during which you can pay any number of <STONE> to build up to 2 <FENCE> each."],
    cost: { wood: 1 },
    implemented: false,
  },
})
