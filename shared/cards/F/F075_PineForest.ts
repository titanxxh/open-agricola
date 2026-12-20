import { defineMinorCard } from '../card-source'

export const F075_PineForest = defineMinorCard({
  meta: {
    id: "F075_PineForest",
    name: "Pine Forest",
    deck: "F",
    number: 75,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each Preparation Phase, if you have no <WOOD>, add 1 <WOOD> from the general supply to this card. If there are 5 <WOOD> on it, move the <WOOD> to your supply. You may not discard <WOOD>."],
    cost: {},
    implemented: false,
  },
})
