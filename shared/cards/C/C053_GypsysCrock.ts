import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getCardDefinitionById } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'C053_GypsysCrock'
const COUNTER_KEY = 'cookedCount'

const tradeAppliedListener: CardListenerRegistration = {
  id: 'C53-gypsys-crock-trade-applied',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter' as ActionHookPhase],
  actions: ['trade-applied'],
  handler: (context): ActionHookResult | void => {
    const sourceId = context.extraData?.sourceId
    if (typeof sourceId !== 'string') return
    const source = getCardDefinitionById(sourceId)
    if (!source?.isCookery && !source?.exchangesUseCookery) return
    const trade = context.eventQuery?.find('resource.exchanged', event => event.exchangeSource === sourceId)
    if (trade && (trade.gained.food ?? 0) <= 0) return
    const cooked = trade
      ? Object.values(trade.paid).reduce((sum, amount) => sum + amount, 0)
      : typeof context.extraData?.times === 'number' ? context.extraData.times : 0
    if (cooked <= 0) return
    const prior = readCardExtraData<number>(context.player, CARD_ID, COUNTER_KEY) ?? 0
    return {
      flow: {
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: COUNTER_KEY, value: prior + cooked },
      },
      sourceCard: CARD_ID,
    }
  },
}

const afterExchangeListener: CardListenerRegistration = {
  id: 'C53-gypsys-crock-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['exchange'],
  handler: (context): ActionHookResult | void => {
    const cooked = readCardExtraData<number>(context.player, CARD_ID, COUNTER_KEY) ?? 0
    if (cooked <= 0) return
    const bonus = Math.floor(cooked / 2)
    const reset = {
      type: 'leaf' as const,
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: { kind: 'set-extra-data', key: COUNTER_KEY, value: 0 },
    }
    if (bonus <= 0) return { flow: reset, sourceCard: CARD_ID }
    return {
      flow: {
        type: 'seq',
        children: [reset, gainLeaf(CARD_ID, { food: bonus })],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [tradeAppliedListener, afterExchangeListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C053_GypsysCrock = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Gypsy's Crock",
    deck: 'C',
    number: 53,
    category: 'FOOD_PROVIDER',
    desc: ["Each time you use a cooking improvement to turn 2 goods into <FOOD> at the same time, you get 1 additional <FOOD>."],
    cost: { clay: 2 },
    vp: 1,
  },
  impl: cardImpl,
})

export const C053_GypsysCrock_impl = C053_GypsysCrock.impl
