import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardDrawnWithFriend, recordHandBeforeDraw } from '../helpers/drink-with-friend'
import { registerHandDiscard } from '../helpers/hand-discard'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W117_ToolLoan'

const { canDiscard, discardCardLeaf } = registerHandDiscard(CARD_ID, ['minor'])

const listener: CardListenerRegistration = {
  id: 'W117-tool-loan-after-drinking',
  cardIds: [CARD_ID],
  phases: ['before'],
  beforeAdmission: 'triggerOnly',
  actionSpaces: 'all',
  handler: context => {
    const drawnCard = getCardDrawnWithFriend(context, CARD_ID)
    if (!drawnCard || !canDiscard(context.player)) return
    return {
      sourceCard: CARD_ID,
      flow: { type: 'seq', optional: true, children: [discardCardLeaf(drawnCard), gainLeaf(CARD_ID, { food: 3 })] },
    }
  },
}

const cardImpl = {
  listeners: [recordHandBeforeDraw(CARD_ID), listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W117_ToolLoan = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Tool Loan",
    deck: "W",
    number: 117,
    category: "FOOD_PROVIDER",
    desc: ["Each time you Drink with a Friend, you can discard the newly drawn Minor Improvement to immediately get 3 <FOOD>."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W117_ToolLoan_impl = W117_ToolLoan.impl
