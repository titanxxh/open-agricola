import { defineMinorCard } from '../card-source'

export const W074_PolePruner = defineMinorCard({
  meta: {
    id: "W074_PolePruner",
    name: "Pole Pruner",
    deck: "W",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of each Harvest, you can place 1 <CIDER> on this card. Once per Harvest, when you get <FRUIT> from at least 1 Fruit Tree, you also get 1 <WOOD> for each <CIDER> on this card."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
