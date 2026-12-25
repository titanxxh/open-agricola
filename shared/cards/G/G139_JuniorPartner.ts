import { defineOccupationCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardDefinitionById } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G139_JuniorPartner'
const listener: CardListenerRegistration = {
  id: 'G139-junior-partner-after-passing-minor',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['improvement'],
  scope: 'any',
  mandatory: true,
  handler: context => {
    const passed = createEventQuery(context.ownActionEvents ?? context.actionEvents ?? context.transactionEvents)
      .has('card.passed', event => getCardDefinitionById(event.cardId)?.passing === true)
    if (!passed) return
    return { flow: gainLeaf(CARD_ID, { food: 2 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G139_JuniorPartner = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Junior Partner",
    deck: "G",
    number: 139,
    category: "FOOD_PROVIDER",
    desc: ["Each time any player (including you) plays a passing Minor Improvement, you get 2 <FOOD>."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const G139_JuniorPartner_impl = G139_JuniorPartner.impl
