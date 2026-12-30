import { defineMinorCard } from '../card-source'

export const W121_NeighborlyBarter = defineMinorCard({
  meta: {
    id: "W121_NeighborlyBarter",
    name: "Neighborly Barter",
    deck: "W",
    number: 121,
    category: "GOODS_PROVIDER",
    desc: ["Immediately choose to get 1 Crop of your choice or 1 <CIDER>. The player on your right gets the other option."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
