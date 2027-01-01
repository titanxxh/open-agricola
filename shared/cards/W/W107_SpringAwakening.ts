import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { sowPlowedFieldListener } from '../helpers/sow-plowed-field'

const CARD_ID = 'W107_SpringAwakening'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, optional: true, actionContext: { trueAction: false } }),
  },
  listeners: [sowPlowedFieldListener({
    id: 'W107-spring-awakening-sow-plowed-field', cardId: CARD_ID, minWater: 1, applies: ({ sourceCard }) => sourceCard === CARD_ID,
  })],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W107_SpringAwakening = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Spring Awakening",
    deck: "W",
    number: 107,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow 1 <FIELD>. If it has access to water, you can also immediately sow in it."],
    cost: { cider: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W107_SpringAwakening_impl = W107_SpringAwakening.impl
