import { defineOccupationCard } from '../card-source'
import type { PaymentPurpose } from '../../contract/events'
import { sumActualPaidResource } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readWorkPhaseTally, workPhaseTallyListener } from '../helpers/work-phase-tally'
import type { CardImpl } from '../registry'

const CARD_ID = 'F117_WoodGatherers'
const PURPOSES: readonly PaymentPurpose[] = ['major-improvement', 'minor-improvement', 'construct', 'stables', 'fencing']

const cardImpl = {
  listeners: [workPhaseTallyListener({
    cardId: CARD_ID,
    actions: ['pay'],
    count: (events, player) => sumActualPaidResource(events, 'wood',
      event => event.actorPlayerId === player.id && PURPOSES.includes(event.paymentFor)),
  })],
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) =>
      readWorkPhaseTally(state, player, CARD_ID) >= 4 ? gainLeaf(CARD_ID, { wood: 2 }) : undefined,
  },
} satisfies CardImpl

export const F117_WoodGatherers = defineOccupationCard({
  meta: {
    id: "F117_WoodGatherers",
    name: "Wood Gatherers",
    deck: "F",
    number: 117,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Work Phase in which you spend 4 or more <WOOD> on Improvements, Rooms, <STABLE>, and/or <FENCE>, you get 2 <WOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
