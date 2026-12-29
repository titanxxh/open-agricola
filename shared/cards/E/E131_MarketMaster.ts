import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { peopleLeftToPlace } from '../../actions/guest-turns'
import type { CardImpl } from '../registry'
import { isResourceMarketSpaceId, isTravelingPlayersSpaceId } from '../helpers/action-space-categories'

const CARD_ID = 'E131_MarketMaster'
const listener: CardListenerRegistration = {
  id: 'E131-market-master-after-place-farmer',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actionSpaces: 'all',
  requiresNewPlacement: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const isTargetSpace = context.state.players.length === 3
      ? isResourceMarketSpaceId(context.space?.id)
      : isTravelingPlayersSpaceId(context.space?.id)
    if (!isTargetSpace) return
    if (peopleLeftToPlace(context.state, context.player, context.actionHooks) > 0) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'occupation',
        optional: true,
        sourceCard: CARD_ID,
        params: { exactCost: { food: 1 } },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E131_MarketMaster = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Market Master',
    deck: 'E',
    number: 131,
    category: 'ACTIONS_BOOSTER',
    desc: ['Immediately after each time you place your last person in a round on the __Traveling Players__ accumulation space, you can play 1 occupation for an occupation cost of 1 <FOOD>. In a 3-player game, use the __Resource Market__ action space instead.'],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const E131_MarketMaster_impl = E131_MarketMaster.impl
