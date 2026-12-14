import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { getAccumulationCollection } from '../helpers/event-provenance'
import { gainLeaf, payGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'A142_Cordmaker'
const listener: CardListenerRegistration = {
  id: 'A142-cordmaker-any-collect-reed',
  cardIds: [CARD_ID],
  actions: ['collect'],
  phases: ['after' as ActionHookPhase],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const collection = getAccumulationCollection(context)
    if (collection?.space.id !== 'reed-bank' || (collection.resources.reed ?? 0) < 2) return

    const triggerPlayer = context.triggerPlayer ?? context.player
    const ownerPlayer = context.ownerPlayer ?? context.player
    const isOwner = ownerPlayer.id === triggerPlayer.id

    return {
      flow: {
        type: 'xor',
        optional: !isOwner,
        children: [
          gainLeaf(CARD_ID, { grain: 1 }),
          payGainFlow({ cardId: CARD_ID, cost: { food: 2 }, gain: { vegetable: 1 } }),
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

export const A142_Cordmaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Cordmaker',
    deck: 'A',
    number: 142,
    category: 'CROP_PROVIDER',
    desc: [
        'Each time any player (including you) takes at least 2 <REED> from the __Reed Bank__ accumulation space, you can choose to take 1 <GRAIN> or buy 1 <VEGETABLE> for 2 <FOOD>.',
      ],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const A142_Cordmaker_impl = A142_Cordmaker.impl
