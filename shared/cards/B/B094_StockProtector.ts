import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import { canStartFencing } from '../../actions/effects/fencing'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import type { CardImpl } from '../registry'

const CARD_ID = 'B094_StockProtector'
const beforeListener: CardListenerRegistration = {
  id: 'B94-stock-protector-before-fencing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fencing'],
  mandatory: true,
  beforeAdmission: 'triggerOnly',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.trueAction === false) return
    return { flow: gainLeaf(CARD_ID, { wood: 2 }), sourceCard: CARD_ID }
  },
}

const immediatelyAfterListener: CardListenerRegistration = {
  id: 'B94-stock-protector-immediately-after-fencing',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actionSpaces: ['fencing'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.trueAction === false) return
    if (peopleLeftToPlace(context.state, context.player, context.actionHooks) <= 0) return
    return {
      flow: { type: 'leaf', actionId: 'place-farmer', optional: true, promptKey: 'ui.interactionStockProtectorPlace' },
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'B94-stock-protector-isdoable-fencing',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['fence'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.doable || context.space?.id !== 'fencing') return
    if (context.actionContext?.skipBeforeTriggers === true) return
    if (context.trueAction === false) return
    if (!evaluateWithGrantedResources(context.state, context.player, { wood: 2 }, (state, player) =>
      canStartFencing(context.actionHooks, state, player, undefined, context.actionContext, { space: context.space, sourceCard: context.sourceCard }))) return
    return { doable: true }
  },
}

const cardImpl = {
  listeners: [beforeListener, immediatelyAfterListener, isDoableListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B094_StockProtector = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Stock Protector",
    deck: "B",
    number: 94,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time before you use the __Fencing__ action space, you get 2 <WOOD>. Immediately after that __Fencing__ action, you can place another person."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const B094_StockProtector_impl = B094_StockProtector.impl
