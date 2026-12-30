import { defineMinorCard } from '../card-source'

export const W103_MasterworkIrrigation = defineMinorCard({
  meta: {
    id: "W103_MasterworkIrrigation",
    name: "Masterwork Irrigation",
    deck: "W",
    number: 103,
    category: "POINTS_PROVIDER",
    desc: ["Immediately place 4 Usage Counters on this card. Each time you sow on a <FIELD> tile that is next to 4 Canals, you can discard 1 of those Usage Counters to get 1 <SCORE>."],
    cost: { reed: 1, wood: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
