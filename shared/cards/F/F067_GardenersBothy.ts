import { defineMinorCard } from '../card-source'

export const F067_GardenersBothy = defineMinorCard({
  meta: {
    id: "F067_GardenersBothy",
    name: "Gardener's Bothy",
    deck: "F",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["Immediately after each time you use the __Farmland__/__Cultivation__ action space, you can move that Person to this card to get 1 <GRAIN>/<VEGETABLE>."],
    cost: { wood: 2, reed: 1 },
    vp: 1,
    implemented: false,
  },
})
