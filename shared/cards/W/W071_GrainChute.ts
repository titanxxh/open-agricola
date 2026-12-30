import { defineMinorCard } from '../card-source'

export const W071_GrainChute = defineMinorCard({
  meta: {
    id: "W071_GrainChute",
    name: "Grain Chute",
    deck: "W",
    number: 71,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each <FIELD> tile that is adjacent to at least 1 Mill."],
    cost: { wood: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
