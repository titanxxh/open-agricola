import { defineMinorCard } from '../card-source'

export const F025_SlapdashRenovation = defineMinorCard({
  meta: {
    id: "F025_SlapdashRenovation",
    name: "Slapdash Renovation",
    deck: "F",
    number: 25,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately after each time you use the __House Redevelopment__ or __Farm Redevelopment__ action space, you can return the Person from that action space to your House."],
    cost: { clay: 1, stone: 1 },
    implemented: false,
  },
})
