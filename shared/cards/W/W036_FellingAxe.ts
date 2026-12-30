import { defineMinorCard } from '../card-source'

export const W036_FellingAxe = defineMinorCard({
  meta: {
    id: "W036_FellingAxe",
    name: "Felling Axe",
    deck: "W",
    number: 36,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["For each <FRUIT> that you get from a Fruit Tree, you also get 1 <WOOD>."],
    cost: { stone: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
