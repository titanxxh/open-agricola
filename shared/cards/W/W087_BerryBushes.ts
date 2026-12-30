import { defineMinorCard } from '../card-source'

export const W087_BerryBushes = defineMinorCard({
  meta: {
    id: "W087_BerryBushes",
    name: "Berry Bushes",
    deck: "W",
    number: 87,
    category: "CROP_PROVIDER",
    desc: ["Each time you take an unconditional __Sow__ action, you can plant <FRUIT> as you would <VEGETABLE>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
