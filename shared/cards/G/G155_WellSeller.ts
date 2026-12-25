import { defineOccupationCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { cardCountsAs, getCardDefinitionById } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G155_WellSeller'
const listener: CardListenerRegistration = {
  id: 'G155-well-seller-after-opponent-well',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['improvement'],
  scope: 'opponent',
  mandatory: true,
  handler: context => {
    const builder = context.triggerPlayer ?? context.player
    const builtWell = createEventQuery(context.ownActionEvents ?? context.actionEvents ?? context.transactionEvents)
      .has('card.played', event => getCardDefinitionById(event.cardId)?.wellIdentity === true
        && cardCountsAs(event.cardId, 'major', builder))
    if (!builtWell) return
    return { flow: gainLeaf(CARD_ID, { wood: 1, stone: 3 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G155_WellSeller = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Well Seller",
    deck: "G",
    number: 155,
    category: "GOODS_PROVIDER",
    desc: ["Each time another player builds the Well Major Improvement, you get 1 <WOOD> and 3 <STONE>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G155_WellSeller_impl = G155_WellSeller.impl
