import { defineMinorCard } from '../card-source'

export const W092_LocalMarket = defineMinorCard({
  meta: {
    id: "W092_LocalMarket",
    name: "Local Market",
    deck: "W",
    number: 92,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you can use this card to exchange any number of Goods as follows:", "<FRUIT> <ARROW> <SHEEP>   <CIDER> <ARROW> <VEGETABLE>", "<CIDER> <ARROW> <PIG>   <FRUIT> & <CIDER> <ARROW> <CATTLE>"],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
