import { defineMinorCard } from '../card-source'

export const W110_FruitStall = defineMinorCard({
  meta: {
    id: "W110_FruitStall",
    name: "Fruit Stall",
    deck: "W",
    number: 110,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <SHEEP>. Additionally, you can pay 1 <FRUIT> to also get 1 <PIG>."],
    cost: { fruit: 1 },
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
