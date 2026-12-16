import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { getCardPrimaryType } from '../helpers/card-type'

const CARD_ID = 'E165_MasterHuntsman'

const majorImprovementListener: CardListenerRegistration = {
  id: 'E165-master-huntsman-after-major',
  cardIds: [CARD_ID],
  phases: ['after' as ActionHookPhase],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const choice = context.choice
    const cardId = choice?.replace(/^major:/, '').replace(/^minor:/, '')
    if (!cardId || getCardPrimaryType(cardId, context.player) !== 'major') return
    return { flow: gainLeaf(CARD_ID, { boar: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { boar: 1 }),
  },
  listeners: [majorImprovementListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E165_MasterHuntsman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Master Huntsman',
    deck: 'E',
    number: 165,
    category: 'LIVESTOCK_PROVIDER',
    desc: [
        'When you play this card and each time you build a major improvement, you get 1 <PIG>.',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const E165_MasterHuntsman_impl = E165_MasterHuntsman.impl
