import { defineMinorCard } from '../card-source'
import { isPartOfSpaceUse } from '../../domain/space'
import type { CardImpl } from '../registry'

const CARD_ID = 'W043_NaturalPhilosophy'

const cardImpl = {
  listeners: [{
    id: 'W043-natural-philosophy-tree-price',
    cardIds: [CARD_ID],
    actions: ['plant-fruit-trees'],
    phases: ['computeCosts'],
    handler: ({ actionContext }) => isPartOfSpaceUse(actionContext, 'fruit-utilization')
      ? { trades: [{ from: { food: 1 }, to: { fruit: 1 }, max: 1, scope: 'action', source: CARD_ID, sourceId: CARD_ID }] }
      : undefined,
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W043_NaturalPhilosophy = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Natural Philosophy",
    deck: "W",
    number: 43,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fruit Utilization__ action space, you can pay 1 <FOOD> (instead of 1 <FRUIT>) for exactly 1 of the newly planted Fruit Trees."],
    cost: { stone: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W043_NaturalPhilosophy_impl = W043_NaturalPhilosophy.impl
