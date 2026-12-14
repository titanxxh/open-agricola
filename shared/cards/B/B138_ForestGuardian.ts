import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { isAccumulationSpace } from '../helpers/action-space-categories'
import { collectTakeAmount, getCollectSource } from '../helpers/partial-take'

const CARD_ID = 'B138_ForestGuardian'

const collectListener: CardListenerRegistration = {
  id: 'B138-forest-guardian-before-opponent-collect',
  cardIds: [CARD_ID],
  actions: ['collect'],
  phases: ['before' as ActionHookPhase],
  scope: 'opponent',
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const source = getCollectSource(context)
    if (!source || !isAccumulationSpace(source)) return
    if (collectTakeAmount(context, 'wood') < 5) return

    const ownerId = context.ownerPlayer?.id
    if (!ownerId) return

    const triggerPlayerId = context.triggerPlayer?.id ?? context.player.id

    return {
      flow: {
        type: 'seq',
        targetPlayerId: triggerPlayerId,
        children: [
          {
            type: 'leaf',
            actionId: 'gain',
            params: {
              food: 1,
              recipientPlayerId: ownerId,
              payerId: triggerPlayerId,
            },
            sourceCard: CARD_ID,
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { wood: 2 }),
  },
  listeners: [collectListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B138_ForestGuardian = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Forest Guardian',
    deck: 'B',
    number: 138,
    category: 'GOODS_PROVIDER',
    desc: [
        'When you play this card, you immediately get 2 <WOOD>. Each time before another player takes at least 5 <WOOD> from an accumulation space, they must first pay you 1 <FOOD>.',
      ],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const B138_ForestGuardian_impl = B138_ForestGuardian.impl
