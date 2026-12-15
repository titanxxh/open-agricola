import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'E160_KelpGatherer'

const listener: CardListenerRegistration = {
  id: 'E160-kelp-gatherer-opponent-fishing',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['before'],
  scope: 'opponent',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'fishing') return
    const triggerPlayerId = context.triggerPlayer?.id ?? context.player.id
    return {
      flow: {
        type: 'seq',
        targetPlayerId: context.ownerPlayer?.id ?? context.player.id,
        children: [
          {
            type: 'leaf',
            actionId: 'gain',
            params: { food: 1, recipientPlayerId: triggerPlayerId },
            sourceCard: CARD_ID,
          },
          gainLeaf(CARD_ID, { vegetable: 1 }),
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

export const E160_KelpGatherer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Kelp Gatherer',
    deck: 'E',
    number: 160,
    category: 'CROP_PROVIDER',
    desc: [
        'Each time another player uses the __Fishing__ accumulation space, they get 1 additional <FOOD> and you get 1 <VEGETABLE>.',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const E160_KelpGatherer_impl = E160_KelpGatherer.impl
