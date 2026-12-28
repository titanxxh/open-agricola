import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'B047_HerringPot'
const listener: CardListenerRegistration = {
  id: 'B47-herring-pot-before-space-use',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'fishing') return
    const request = {
      cardId: CARD_ID,
      playerId: context.player.id,
      startRound: context.state.round + 1,
      count: 3,
      resources: { food: 1 },
    }
    return { flow: futureMeeplesNode(request), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B047_HerringPot = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Herring Pot',
    deck: 'B',
    number: 47,
    category: 'FOOD_PROVIDER',
    desc: ['Each time you use the __Fishing__ accumulation space, place 1 <FOOD> on each of the next 3 round spaces. At the start of these rounds, you get the <FOOD>.'],
    cost: { clay: 1 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const B047_HerringPot_impl = B047_HerringPot.impl
