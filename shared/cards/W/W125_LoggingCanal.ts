import { defineMinorCard } from '../card-source'

export const W125_LoggingCanal = defineMinorCard({
  meta: {
    id: "W125_LoggingCanal",
    name: "Logging Canal",
    deck: "W",
    number: 125,
    category: "GOODS_PROVIDER",
    desc: ["Once per Round, when you use a <WOOD> accumulation space while having 4/8/12 or more Canal tokens in your Farmyard, you can pay 1 <WOOD> to get 1 <FOOD>/1 Building Resource of your choice/1 <SCORE>. If you do, place the <WOOD> on the accumulation space."],
    cost: { clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
