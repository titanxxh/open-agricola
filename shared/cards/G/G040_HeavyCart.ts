import { defineMinorCard } from '../card-source'

export const G040_HeavyCart = defineMinorCard({
  meta: {
    id: "G040_HeavyCart",
    name: "Heavy Cart",
    deck: "G",
    number: 40,
    category: "GOODS_PROVIDER",
    desc: ["Each time you take Building Resources from an action space, you get 1 additional Resource of a type that you just took."],
    cost: { wood: 2 },
    prerequisite: "2 Animals",
    implemented: false,
  },
})
