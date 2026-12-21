import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G077_StoneSupport'

export const G077_StoneSupport = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Stone Support",
    deck: "G",
    number: 77,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You no longer need <CLAY> to renovate."],
    cost: { stone: 1 },
  },
  impl: {
    modifiers: [
      {
        type: 'remove-resource',
        cardId: CARD_ID,
        appliesTo: ['renovation'],
        resources: ['clay'],
      },
    ],
  } satisfies CardImpl,
})

export const G077_StoneSupport_impl = G077_StoneSupport.impl
