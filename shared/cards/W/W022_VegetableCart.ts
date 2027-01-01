import { defineMinorCard } from '../card-source'
import { harvestExtraFieldCrop } from '../helpers/extra-field-crop'
import type { CardImpl } from '../registry'

const CARD_ID = 'W022_VegetableCart'

const cardImpl = {
  prerequisiteCheck: ({ canals = [] }) => canals.length >= 3,
  effect: {
    id: CARD_ID,
    onStartHarvestFieldPhase: harvestExtraFieldCrop({ cardId: CARD_ID, crop: 'vegetable', selectionEffect: 'w022-vegetable-cart-selected-round' }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W022_VegetableCart = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Vegetable Cart",
    deck: "W",
    number: 22,
    category: "CROP_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you can harvest (up to) 2 <VEGETABLE> from each <VEGETABLE> <FIELD>."],
    cost: {},
    prerequisite: "3 Canal tokens",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W022_VegetableCart_impl = W022_VegetableCart.impl
