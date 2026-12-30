import { defineMinorCard } from '../card-source'

export const W131_EelTraps = defineMinorCard({
  meta: {
    id: "W131_EelTraps",
    name: "Eel Traps",
    deck: "W",
    number: 131,
    category: "FOOD_PROVIDER",
    desc: ["Immediately return any number of Canals from your Farmyard to your supply. (The remaining Canals must be connected and your Mills must have access to water.) If you do, you immediately get 3 <FOOD> per removed Canal."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
