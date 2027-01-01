import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardDrawnWithFriend, recordHandBeforeDraw } from '../helpers/drink-with-friend'
import { canStartGrantedAction } from '../helpers/granted-action'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W028_OddBrew'

const listener: CardListenerRegistration = {
  id: 'W028-odd-brew-after-drinking',
  cardIds: [CARD_ID],
  phases: ['before'],
  beforeAdmission: 'triggerOnly',
  actionSpaces: 'all',
  handler: context => {
    const { state, player, actionHooks } = context
    const drawnCard = getCardDrawnWithFriend(context, CARD_ID)
    if (!drawnCard || isUsedThisRound(state, player, CARD_ID)) return
    const play = {
      actionId: 'improvement',
      params: { types: ['minor'], allowedPurchases: [drawnCard], exactCost: {} },
      actionContext: { trueAction: false },
    }
    if (!canStartGrantedAction({ cardId: CARD_ID, ...play }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [markUsedThisRoundLeaf(state, CARD_ID), { type: 'leaf', ...play, sourceCard: CARD_ID }],
      },
    }
  },
}

const cardImpl = {
  listeners: [recordHandBeforeDraw(CARD_ID), listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W028_OddBrew = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Odd Brew",
    deck: "W",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, immediately after you Drink with a Friend, you can play the new Minor Improvement at no cost if you meet its prerequisites."],
    cost: { wood: 2 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W028_OddBrew_impl = W028_OddBrew.impl
