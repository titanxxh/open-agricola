import { defineMinorCard } from '../card-source'

export const G009_DairySupply = defineMinorCard({
  meta: {
    id: "G009_DairySupply",
    name: "Dairy Supply",
    deck: "G",
    number: 9,
    category: "LIVESTOCK_PROVIDER",
    desc: ["If the __Fishing__ accumulation space is occupied, you immediately get 1 <SHEEP>. If the __Sheep Market__ accumulation space is occupied, you immediately get 1 <CATTLE>."],
    cost: { food: 1 },
    passing: true,
    implemented: false,
  },
})
