import { defineMinorCard } from '../card-source'

export const W132_CiderJubilee = defineMinorCard({
  meta: {
    id: "W132_CiderJubilee",
    name: "Cider Jubilee",
    deck: "W",
    number: 132,
    category: "ACTIONS_BOOSTER",
    desc: ["At the start of Round 12, if you have 3 Occupations in front of you and <SHEEP>, <PIG>, and <CATTLE> on your Farm, you can take a __Family Growth Even without Room__ action."],
    cost: { cider: 2 },
    prerequisite: "Play in Round 11 or before",
    maxRound: 11,
    requiresIrrigation: true,
    implemented: false,
  },
})
