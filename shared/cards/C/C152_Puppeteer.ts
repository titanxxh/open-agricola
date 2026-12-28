import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'
import { isTravelingPlayersSpaceId } from '../helpers/action-space-categories'
import { canStartAfterFee } from '../helpers/granted-action'

const CARD_ID = 'C152_Puppeteer'
const OCCUPATION_PARAMS = { exactCost: {} }
const listener: CardListenerRegistration = {
  id: 'C152-puppeteer-opponent-traveling-players',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['after'],
  scope: 'opponent',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isTravelingPlayersSpaceId(context.space?.id)) return
    const triggerPlayerId = context.triggerPlayer?.id ?? context.player.id
    const owner = context.ownerPlayer ?? context.player
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { food: 1 }, actionId: 'occupation', params: OCCUPATION_PARAMS }, context.state, owner, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          {
            type: 'leaf',
            actionId: 'pay',
            params: { food: 1 },
            sourceCard: CARD_ID,
          },
          {
            type: 'leaf',
            actionId: 'gain',
            params: { food: 1, recipientPlayerId: triggerPlayerId },
            sourceCard: CARD_ID,
          },
          {
            type: 'leaf',
            actionId: 'occupation',
            sourceCard: CARD_ID,
            params: OCCUPATION_PARAMS,
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C152_Puppeteer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Puppeteer',
    deck: 'C',
    number: 152,
    category: 'ACTIONS_BOOSTER',
    desc: [
        'Each time another player uses the __Traveling Players__ accumulation space, you can pay them 1 <FOOD> to immediately play an occupation without paying an occupation cost.',
      ],
    cost: {},
    players: '4+',
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const C152_Puppeteer_impl = C152_Puppeteer.impl
