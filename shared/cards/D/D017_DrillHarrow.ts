import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { canStartAfterFee } from '../helpers/granted-action'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { isUnconditionalSow } from '../../actions/effects/sow'

const CARD_ID = 'D017_DrillHarrow'

const canPlowAfterFee = (context: CardListenerContext) =>
  canStartAfterFee({ cardId: CARD_ID, fee: { food: 3 }, actionId: 'plow' }, context.state, context.player, context.actionHooks)

const beforeSowListener: CardListenerRegistration = {
  id: 'D17-drill-harrow-before-sow',
  cardIds: [CARD_ID],
  phases: ['before' as ActionHookPhase],
  actions: ['sow'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isUnconditionalSow(context.actionContext, context.player)) return
    if (!canPlowAfterFee(context)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: { food: 3 } }),
          { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'D17-drill-harrow-isdoable-sow',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['sow'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.doable) return
    if (context.actionContext?.skipBeforeTriggers === true) return
    if (!isUnconditionalSow(context.actionContext, context.player)) return
    if (!canPlowAfterFee(context)) return
    return { doable: true }
  },
}

const cardImpl = {
  listeners: [beforeSowListener, isDoableListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D017_DrillHarrow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Drill Harrow',
    deck: 'D',
    number: 17,
    category: 'FARM_PLANNER',
    desc: ['Each time before you take an unconditional __Sow__ action, you can pay 3 <FOOD> to plow 1 <FIELD>.'],
    cost: { wood: 1 },
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const D017_DrillHarrow_impl = D017_DrillHarrow.impl
