import { defineMinorCard } from '../card-source'

export const F063_Steamer = defineMinorCard({
  meta: {
    id: "F063_Steamer",
    name: "Steamer",
    deck: "F",
    number: 63,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<GRAIN> & <VEGETABLE> <ARROW> 5 <FOOD>   <GRAIN> & <PIG> <ARROW> 5 <FOOD>",
      "<GRAIN> & <SHEEP> <ARROW> 4 <FOOD>   <GRAIN> & <CATTLE> <ARROW> 6 <FOOD>",
    ],
    cost: { wood: 1 },
    isCookery: true,
    implemented: false,
  },
})
