import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { createEventQuery } from '../../events/query'
import { getCardDefinitionById } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H054_Plane'

const listener: CardListenerRegistration = {
  id: 'H054-plane-after-joinery',
  cardIds: [CARD_ID],
  actions: ['exchange'],
  phases: ['after'],
  handler: context => {
    const wood = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.gained.food ?? 0) > 0 && getCardDefinitionById(event.exchangeSource ?? '')?.joineryIdentity === true)
      .reduce((sum, event) => sum + (event.paid.wood ?? 0), 0)
    if (wood > 0) return { flow: gainLeaf(CARD_ID, { food: wood }), sourceCard: CARD_ID }
  },
}

const cardImpl = { listeners: [listener] } satisfies CardImpl

export const H054_Plane = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Plane",
    deck: "H",
    number: 54,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the Joinery, an upgrade thereof, or the Joiner to turn <WOOD> into <FOOD>, you get 1 additional <FOOD> per <WOOD>."],
    cost: {},
    implemented: true,
  },
  impl: cardImpl,
})

export const H054_Plane_impl = H054_Plane.impl
