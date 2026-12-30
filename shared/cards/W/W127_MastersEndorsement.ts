import { defineMinorCard } from '../card-source'

export const W127_MastersEndorsement = defineMinorCard({
  meta: {
    id: "W127_MastersEndorsement",
    name: "Master's Endorsement",
    deck: "W",
    number: 127,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use the __Fruit Seeds__ action space, you can discard 1 Minor Improvement from your hand to immediately get 1 <SCORE>."],
    cost: {},
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
