import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionFlow } from '../../contract/types'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { sumActualPaidResource } from '../helpers/event-provenance'
import type { CardImpl } from '../registry'

const CARD_ID = 'D074_RoyalWood'
const COUNTED_WHEN_PAID = new Set(['major-improvement', 'minor-improvement', 'stables'])

const isFarmExpansionBody = (actionContext: Record<string, unknown> | undefined): boolean => {
  const origin = actionContext?.sourceLocation as { kind?: unknown; spaceId?: unknown } | undefined
  return origin?.kind === 'actionSpace' && origin.spaceId === 'farm-expansion'
}

const paidWood = (context: CardListenerContext, purposes: ReadonlySet<string>): number =>
  sumActualPaidResource(context.actionEvents ?? context.transactionEvents, 'wood', (event) => purposes.has(event.paymentFor))

const setWoodSpent = (context: CardListenerContext, change: number, silent?: true): ActionFlow => ({
  type: 'leaf',
  actionId: 'special-effect',
  sourceCard: CARD_ID,
  params: {
    kind: 'set-extra-data',
    key: 'woodSpent',
    value: (readCardExtraData<number>(context.player, CARD_ID, 'woodSpent') ?? 0) + change,
    ...(silent ? { silent } : {}),
  },
})

const afterRoomsListener: CardListenerRegistration = {
  id: 'D74-royal-wood-after',
  cardIds: [CARD_ID],
  actions: ['construct'],
  phases: ['after' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isFarmExpansionBody(context.actionContext)) return
    const wood = paidWood(context, new Set(['construct']))
    if (wood > 0) return { flow: setWoodSpent(context, wood), sourceCard: CARD_ID }
  },
}

const afterPayListener: CardListenerRegistration = {
  id: 'D74-royal-wood-after-pay',
  cardIds: [CARD_ID],
  actions: ['pay'],
  phases: ['after' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const wood = paidWood(context, COUNTED_WHEN_PAID)
    if (wood > 0) return { flow: setWoodSpent(context, wood), sourceCard: CARD_ID }
  },
}

const uncountOtherStablesListener: CardListenerRegistration = {
  id: 'D74-royal-wood-after-other-stables',
  cardIds: [CARD_ID],
  actions: ['stables'],
  phases: ['after' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (isFarmExpansionBody(context.actionContext)) return
    const wood = paidWood(context, new Set(['stables']))
    if (wood > 0) return { flow: setWoodSpent(context, -wood, true), sourceCard: CARD_ID, countCardUse: false }
  },
}

const cardImpl = {
  listeners: [afterRoomsListener, afterPayListener, uncountOtherStablesListener],
  effect: {
  id: CARD_ID,
  onBuy: (_state, player) => {
    writeCardExtraData(player, CARD_ID, 'woodSpent', 0)
    writeCardExtraData(player, CARD_ID, 'woodBefore', 0)
  },
  timedRules: [{ retainAfterCardLeaves: true, key: 'paid-wood-refund', at: { kind: 'card-positive', fact: 'woodSpent', clock: 'current-turn', phase: 'onEndTurn' }, body: { kind: 'operation', operation: { kind: 'card-fact-refund', fact: 'woodSpent', divisor: 2, resource: 'wood' } } }],
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D074_RoyalWood = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Royal Wood',
    deck: 'D',
    number: 74,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: [
        'At the end of each turn in which you use the __Farm Expansion__ action space or build an improvement, you get 1 <WOOD> back for every 2 <WOOD> paid during those actions (rounded down).',
      ],
    cost: { food: 1 },
  },
  impl: cardImpl,
})

export const D074_RoyalWood_impl = D074_RoyalWood.impl
