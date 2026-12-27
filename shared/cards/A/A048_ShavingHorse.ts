import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { hasExchangeGained, hasResourceMovedToPlayer } from '../helpers/event-provenance'
import { payLeaf, gainLeaf } from '../helpers/pay-gain-node'
import type { ActionFlow, PlayerState } from '../../contract/types'
import { isHarvestReap } from '../../actions/helpers/reap-listener'
import type { CardImpl } from '../registry'

const CARD_ID = 'A048_ShavingHorse'

const exchangeFlow = (player: PlayerState): ActionFlow | undefined => {
  const currentWood = player.resources.wood ?? 0
  if (currentWood < 5) return
  return {
    type: 'seq',
    optional: currentWood < 7,
    children: [
      payLeaf({ cardId: CARD_ID, cost: { wood: 1 } }),
      gainLeaf(CARD_ID, { food: 3 }),
    ],
  }
}

const checkAndExchange = (
  context: CardListenerContext,
): ActionHookResult | void => {
  if (isHarvestReap(context)) return
  const events = context.actionEvents ?? context.transactionEvents
  const playerId = context.player.id
  const gainedWood = hasResourceMovedToPlayer(events, 'wood', playerId) ||
    hasExchangeGained(events, 'wood', (event) =>
      event.gainedTo.kind === 'player' && event.gainedTo.playerId === playerId,
    )
  if (!gainedWood) return
  const flow = exchangeFlow(context.player)
  if (flow) return { flow, sourceCard: CARD_ID }
}

const afterObtainListener: CardListenerRegistration = {
  id: 'A48-shaving-horse-after-obtain',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['gain', 'collect', 'receive', 'reap'],
  handler: checkAndExchange,
}

const afterExchangeListener: CardListenerRegistration = {
  id: 'A48-shaving-horse-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['exchange'],
  handler: checkAndExchange,
}

const cardImpl = {
  listeners: [afterObtainListener, afterExchangeListener],
  effect: {
    id: CARD_ID,
    onAfterReap: (state, player) => (state.harvestReapSummary?.[player.id]?.resources.wood ?? 0) > 0
      ? exchangeFlow(player) : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A048_ShavingHorse = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Shaving Horse',
    deck: 'A',
    number: 48,
    category: 'FOOD_PROVIDER',
    desc: ['Each time after you obtain at least 1 <WOOD>, if you then have 5 or more <WOOD> in your supply, you can exchange 1 <WOOD> for 3 <FOOD>. With 7 or more <WOOD>, you must do so.'],
    cost: { wood: 1 },
    waresSalesmanGains: [{ wood: 1, reed: 1 }],
  },
  impl: cardImpl,
})

export const A048_ShavingHorse_impl = A048_ShavingHorse.impl
