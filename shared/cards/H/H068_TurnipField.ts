import { defineMinorCard } from '../card-source'
import { makeCardFieldImpl } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'H068_TurnipField'

const base = makeCardFieldImpl(CARD_ID, { allowedCrops: ['vegetable'], capacity: 1 })

const cardImpl = {
  ...base,
  effect: {
    ...base.effect,
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'sow', sourceCard: CARD_ID, optional: true }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H068_TurnipField = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Turnip Field",
    deck: "H",
    number: 68,
    category: "CROP_PROVIDER",
    desc: ["This card is a <FIELD> that can only grow <VEGETABLE>. When you play this card, you can also take a __Sow__ action."],
    cost: { food: 1 },
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    isField: true,
    cardField: { allowedCrops: ['vegetable'], capacity: 1 },
  },
  presentation: { cardFields: true },
  impl: cardImpl,
})

export const H068_TurnipField_impl = H068_TurnipField.impl
