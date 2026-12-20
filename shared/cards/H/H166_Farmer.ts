import { defineOccupationCard } from '../card-source'

export const H166_Farmer = defineOccupationCard({
  meta: {
    id: "H166_Farmer",
    name: "Farmer",
    deck: "H",
    number: 166,
    category: "LIVESTOCK_PROVIDER",
    desc: ["The next time you build at least 3 <FENCE> during a __Build Fences__ action, you also get 1 <PIG>. Each time after that, you get 1 <CATTLE> instead of the <PIG>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
