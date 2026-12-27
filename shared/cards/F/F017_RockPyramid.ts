import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { createEventQuery } from '../../events/query'
import { sumActualPaidResource } from '../helpers/event-provenance'

const CARD_ID = 'F017_RockPyramid'

const plow: ActionFlow = { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext: { trueAction: false } }
const plowUpTo = (count: number): ActionFlow =>
  count <= 1 ? { ...plow, optional: true } : { type: 'seq', optional: true, children: [plow, plowUpTo(count - 1)] }

const listener: CardListenerRegistration = {
  id: `${CARD_ID}-after-construct`,
  cardIds: [CARD_ID],
  actions: ['construct'],
  phases: ['after'],
  handler: ({ player, actionEvents, transactionEvents }) => {
    const events = actionEvents ?? transactionEvents
    const rooms = createEventQuery(events).filter('farm.roomBuilt').flatMap(event => event.rooms)
      .filter(room => room.playerId === player.id && room.type === 'stone').length
    if (rooms === 0) return
    const stone = sumActualPaidResource(events, 'stone', event => event.actorPlayerId === player.id && event.paymentFor === 'construct')
    return { flow: plowUpTo(rooms + Math.min(rooms, stone)), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F017_RockPyramid = defineMinorCard({
  meta: {
    id: "F017_RockPyramid",
    name: "Rock Pyramid",
    deck: "F",
    number: 17,
    category: "FARM_PLANNER",
    desc: ["Each time you build a <STONE> Room, you can also plow 1 <FIELD>. If you paid at least 1 <STONE> for that Room, you can plow up to 2 <FIELD> instead."],
    cost: {},
    implemented: true,
  },
  impl: cardImpl,
})

export const F017_RockPyramid_impl = F017_RockPyramid.impl
