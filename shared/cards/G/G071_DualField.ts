import { defineMinorCard } from '../card-source'
import { makeCardFieldImpl } from '../helpers/card-field'

const CARD_ID = 'G071_DualField'

const cardImpl = makeCardFieldImpl(CARD_ID, {
  allowedCrops: ['grain', 'vegetable'],
  capacity: 2,
})

export const G071_DualField = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Dual Field",
    deck: "G",
    number: 71,
    category: "CROP_PROVIDER",
    desc: ["You can plant 2 different Crops on this card as though it were 2 <FIELD>, but it is considered 1 <FIELD>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    isField: true,
    cardField: { allowedCrops: ['grain', 'vegetable'], capacity: 2 },
  },
  presentation: { cardFields: true },
  impl: cardImpl,
})

export const G071_DualField_impl = G071_DualField.impl
