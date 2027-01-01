import { defineMinorCard } from '../card-source'
import { isPartOfSpaceUse } from '../../domain/space'
import type { CardImpl } from '../registry'

const CARD_ID = 'W093_SolidSubstitute'

const SUBSTITUTES = ['reed', 'stone'] as const

const cardImpl = {
  listeners: [{
    id: 'W093-solid-substitute-canal-price',
    cardIds: [CARD_ID],
    actions: ['build-canals'],
    phases: ['computeCosts'],
    handler: ({ actionContext }) => isPartOfSpaceUse(actionContext, 'irrigation')
      ? { trades: SUBSTITUTES.map(resource => ({ from: { [resource]: 1 }, to: { wood: 1 }, scope: 'unit', source: CARD_ID, sourceId: CARD_ID })) }
      : undefined,
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W093_SolidSubstitute = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Solid Substitute",
    deck: "W",
    number: 93,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Irrigation__ action space, you can pay any combination of <WOOD>, <REED>, or <STONE> to build Canals."],
    cost: {},
    vp: 1,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W093_SolidSubstitute_impl = W093_SolidSubstitute.impl
