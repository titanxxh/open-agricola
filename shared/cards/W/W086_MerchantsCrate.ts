import { defineMinorCard } from '../card-source'

export const W086_MerchantsCrate = defineMinorCard({
  meta: {
    id: "W086_MerchantsCrate",
    name: "Merchant's Crate",
    deck: "W",
    number: 86,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 Building Resource or Crop of your choice."],
    cost: { cider: 1 },
    vp: 1,
    requiresIrrigation: true,
    implemented: false,
  },
})
