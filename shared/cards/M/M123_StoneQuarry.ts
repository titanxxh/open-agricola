import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { setStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'
import { setUsageCounterLeaf, usageCounters } from './moor-batch1-helpers'

const CARD_ID = 'M123_StoneQuarry'

const listener: CardListenerRegistration = {
  id: 'M123-stone-quarry-before-hiring-fair',
  cardIds: [CARD_ID],
  phases: ['before' as ActionHookPhase],
  actions: ['moor-action'],
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.moorAction?.actionId !== 'hiring-fair') return
    const player = context.ownerPlayer ?? context.player
    const stone = player.cardStates[CARD_ID]?.counters?.stone
    const take = { type: 'leaf' as const, actionId: 'take-from-card', sourceCard: CARD_ID, params: { stone: 1 } }
    if (stone !== undefined) return stone > 0 ? { flow: take, sourceCard: CARD_ID } : undefined
    const remaining = usageCounters(player, CARD_ID)
    if (remaining <= 0) return
    return {
      flow: {
        type: 'seq',
        children: [
          setUsageCounterLeaf(CARD_ID, 0),
          { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { stone: remaining } },
          take,
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      setStoredResource(player, CARD_ID, 'stone', state.players.length === 3 ? 3 : 5)
    },
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const M123_StoneQuarry = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Stone Quarry",
    deck: "M",
    number: 123,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: [
        "Place 5 <STONE>--only 3 <STONE> in 3-player games--on this card. Each time you take the __Hiring Fair__ special action, you also get 1 <STONE> from this card."
    ],
    cost: {
        "food": 3
    },
    vp: 1,
    implemented: true,
    requiresFarmersOfTheMoor: true,
  },
  presentation: { counters: ['stone'] },
  impl: cardImpl,
})

export const M123_StoneQuarry_impl = M123_StoneQuarry.impl
