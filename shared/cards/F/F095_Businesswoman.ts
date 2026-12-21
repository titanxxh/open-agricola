import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'F095_Businesswoman'

const improvement = (optional: boolean): ActionFlow => ({
  type: 'leaf',
  actionId: 'improvement',
  optional,
  sourceCard: CARD_ID,
  actionContext: { types: ['major', 'minor'], trueAction: false },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq' as const,
      optional: true,
      children: [improvement(false), improvement(true)],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F095_Businesswoman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Businesswoman",
    deck: "F",
    number: 95,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, you can immediately build up to 2 Major and/or Minor Improvements by paying their costs."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F095_Businesswoman_impl = F095_Businesswoman.impl
