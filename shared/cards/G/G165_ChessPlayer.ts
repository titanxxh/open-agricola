import { defineOccupationCard } from '../card-source'

export const G165_ChessPlayer = defineOccupationCard({
  meta: {
    id: "G165_ChessPlayer",
    name: "Chess Player",
    deck: "G",
    number: 165,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you use the __Reed Bank__ accumulation space, you also get 1 <STONE>. Each time you use the __Sheep Market__ accumulation space, you also get 1 <PIG>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
