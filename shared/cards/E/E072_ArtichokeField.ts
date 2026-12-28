import { defineMinorCard } from '../card-source'
import { makeCardFieldImpl } from '../helpers/card-field'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'E072_ArtichokeField'

const cardImpl = makeCardFieldImpl(
  CARD_ID,
  { allowedCrops: ['grain', 'vegetable'], capacity: 1 },
  {
    onReap: ({ trigger }) => {
      if (trigger.phase !== 'harvest') return
      return gainLeaf(CARD_ID, { food: 1 })
    },
  },
)

export const E072_ArtichokeField = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Artichoke Field',
    deck: 'E',
    number: 72,
    category: 'CROP_PROVIDER',
    desc: [
        'This card is a <FIELD>. During the field phase of each harvest, if you harvest at least 1 good from this card, you also get 1 <FOOD>.',
      ],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: '2 Occupations',
    occupationPrerequisites: { min: 2 },
    isField: true,
    cardField: { allowedCrops: ['grain', 'vegetable'], capacity: 1 },
  },
  presentation: { cardFields: true },
  impl: cardImpl,
})

export const E072_ArtichokeField_impl = E072_ArtichokeField.impl
