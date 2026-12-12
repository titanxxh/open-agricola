import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { fieldOperationFlow, fieldOperationTargets } from '../../actions/plans/field-operation'
import type { CardImpl } from '../registry'

const CARD_ID = 'C069_LandConsolidation'
const operation = { kind: 'replace', from: 'grain', fromAmount: 3, to: 'vegetable', toAmount: 1 } as const

const anytimeListener: CardListenerRegistration = {
  id: 'C69-land-consolidation-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  preScoring: true,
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

export const C069_LandConsolidation = defineMinorCard({
  presentation: { stack: true },
  meta: {
    id: CARD_ID,
    name: 'Land Consolidation',
    deck: 'C',
    number: 69,
    category: 'CROP_PROVIDER',
    desc: [
        'At any time, if you have a <GRAIN> <FIELD> with exactly 3 sown <GRAIN>, you can exchange the <GRAIN> on the <FIELD> for 1 <VEGETABLE> on the <FIELD>.',
      ],
    cost: {},
  },
  impl: cardImpl,
})

export const C069_LandConsolidation_impl = C069_LandConsolidation.impl
