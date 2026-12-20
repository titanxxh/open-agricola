import { defineMinorCard } from '../card-source'

export const H070_PotatoDibber = defineMinorCard({
  meta: {
    id: "H070_PotatoDibber",
    name: "Potato Dibber",
    deck: "H",
    number: 70,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow, place 1 additional <VEGETABLE> in each <VEGETABLE> <FIELD> that you sow."],
    cost: { wood: 1 },
    implemented: false,
  },
})
