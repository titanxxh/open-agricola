import { defineOccupationCard } from '../card-source'
import { makeCardFieldImpl } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'F115_LandscapeGardener'
const base = makeCardFieldImpl(CARD_ID, {
  allowedCrops: ['grain', 'vegetable'],
  capacity: 2,
})

const cardImpl = {
  ...base,
  effect: {
    ...base.effect,
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf' as const,
      actionId: 'sow',
      sourceCard: CARD_ID,
      optional: true,
    }),
  },
} satisfies CardImpl

export const F115_LandscapeGardener = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Landscape Gardener",
    deck: "F",
    number: 115,
    category: "CROP_PROVIDER",
    desc: ["You can plant on this card as though it were 2 <FIELD>, but it is considered 1 <FIELD>. When you play this card, you can immediately take a __Sow__ action."],
    cost: {},
    players: "1+",
    isField: true,
    cardField: { allowedCrops: ['grain', 'vegetable'], capacity: 2 },
  },
  presentation: { cardFields: true },
  impl: cardImpl,
})

export const F115_LandscapeGardener_impl = F115_LandscapeGardener.impl
