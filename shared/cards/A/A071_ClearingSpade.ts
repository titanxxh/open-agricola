import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { CROPS } from '../../contract/field-crops'
import { fieldOperationFlow, fieldOperationTargets } from '../../actions/plans/field-operation'
import type { CardImpl } from '../registry'

const CARD_ID = 'A071_ClearingSpade'
const operation = { kind: 'move', amount: 1, sourceCrops: CROPS } as const

const anytimeListener: CardListenerRegistration = {
  id: 'A71-clearing-spade-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const targets = fieldOperationTargets(context.player, operation)
    if (targets.length === 0) return
    return {
      flow: fieldOperationFlow(CARD_ID, operation, targets),
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [anytimeListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A071_ClearingSpade = defineMinorCard({
  presentation: { stack: true },
  meta: {
    id: CARD_ID,
    name: 'Clearing Spade',
    deck: 'A',
    number: 71,
    category: 'CROP_PROVIDER',
    desc: ['At any time, you can move 1 crop from a planted <FIELD> containing at least 2 crops to an empty <FIELD>.'],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const A071_ClearingSpade_impl = A071_ClearingSpade.impl
