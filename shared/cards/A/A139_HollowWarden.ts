import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import { FIREPLACE_IDS } from '../helpers/major-copies'
import type { CardImpl } from '../registry'
import { isHollowSpaceId } from '../helpers/action-space-categories'

const CARD_ID = 'A139_HollowWarden'
const ALLOWED_PURCHASES = [...FIREPLACE_IDS, 'A060_OrientalFireplace']

const hollowListener: CardListenerRegistration = {
  id: 'A139-hollow-warden-before-hollow',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isHollowSpaceId(context.space?.id)) return
    return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf',
      actionId: 'improvement',
      optional: true,
      sourceCard: CARD_ID,
      actionContext: { trueAction: false },
      params: { allowedPurchases: ALLOWED_PURCHASES },
    }),
  },
  listeners: [hollowListener],
  reaches: ALLOWED_PURCHASES,
} satisfies CardImpl

export const A139_HollowWarden = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Hollow Warden',
    deck: 'A',
    number: 139,
    category: 'FOOD_PROVIDER',
    desc: [
        'When you play this card, you immediately get a __Major Improvement__ action to build a Fireplace. Each time you use the __Hollow__ accumulation space, you also get 1 <FOOD>.',
      ],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const A139_HollowWarden_impl = A139_HollowWarden.impl
