import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { PaymentPurpose } from '../../contract/events'
import { sumActualPaidResource } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F119_BranchCollector'
const PURPOSES: readonly PaymentPurpose[] = ['construct', 'renovation', 'major-improvement', 'minor-improvement']

const listener: CardListenerRegistration = {
  id: `${CARD_ID}-after-pay`,
  cardIds: [CARD_ID],
  actions: ['pay'],
  phases: ['after'],
  mandatory: true,
  handler: ({ ownActionEvents, actionEvents, transactionEvents, player }) => {
    const events = ownActionEvents ?? actionEvents ?? transactionEvents
    const spent = (resource: 'clay' | 'stone') => sumActualPaidResource(events, resource,
      event => event.actorPlayerId === player.id && PURPOSES.includes(event.paymentFor))
    if (spent('clay') + spent('stone') <= 0) return
    return { flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F119_BranchCollector = defineOccupationCard({
  meta: {
    id: "F119_BranchCollector",
    name: "Branch Collector",
    deck: "F",
    number: 119,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately before each time you spend <CLAY> or <STONE> for a Room, renovation, or Improvement, you get 1 <WOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
