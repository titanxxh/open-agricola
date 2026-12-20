import { defineMinorCard } from '../card-source'

export const H042_BeachHuts = defineMinorCard({
  meta: {
    id: "H042_BeachHuts",
    name: "Beach Huts",
    deck: "H",
    number: 42,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Fishing__ or __Reed Bank__ accumulation space, you can also either place 1 <STABLE> between them at no cost or get 1 <FOOD> and 1 <REED> per <STABLE> there."],
    cost: { wood: 1 },
    implemented: false,
  },
})
