import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { sumActualPaidResource } from '../helpers/event-provenance'
import { gainLeaf, payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H143_StoneAcquisitor'
const listener: CardListenerRegistration = {
  id: 'H143-stone-acquisitor-after-opponent-payment',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['pay'],
  scope: 'opponent',
  handler: context => {
    const stone = sumActualPaidResource(context.actionEvents ?? context.transactionEvents, 'stone', event =>
      event.paymentFor === 'major-improvement' || event.paymentFor === 'minor-improvement')
    if (stone === 0) return
    if (context.state.players.length === 3) return { flow: gainLeaf(CARD_ID, { stone: 1 }), sourceCard: CARD_ID }
    return payGainNode({ cardId: CARD_ID, cost: { food: 1 }, gain: { stone: 1 } })
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H143_StoneAcquisitor = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Stone Acquisitor",
    deck: "H",
    number: 143,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time another player pays at least 1 <STONE> for a Major or Minor Improvement, you can get 1 <STONE> for 1 <FOOD>. In a 3-player game, that <STONE> costs you nothing."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const H143_StoneAcquisitor_impl = H143_StoneAcquisitor.impl
