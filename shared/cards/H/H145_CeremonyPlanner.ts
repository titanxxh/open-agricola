import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getRoomsBuiltThisAction } from '../helpers/construction-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H145_CeremonyPlanner'
const opponentListener: CardListenerRegistration = {
  id: 'H145-ceremony-planner-after-opponent-room',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['construct'],
  scope: 'opponent',
  mandatory: true,
  handler: context => {
    if (getRoomsBuiltThisAction(context) === 0) return
    return { flow: gainLeaf(CARD_ID, { reed: 1 }), sourceCard: CARD_ID }
  },
}

const ownListener: CardListenerRegistration = {
  id: 'H145-ceremony-planner-before-own-room',
  cardIds: [CARD_ID],
  phases: ['before'],
  actions: ['construct'],
  handler: ({ state }) => {
    if (state.players.length !== 3) return
    return { flow: gainLeaf(CARD_ID, { reed: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [opponentListener, ownListener],
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { reed: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H145_CeremonyPlanner = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Ceremony Planner",
    deck: "H",
    number: 145,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately, and each time another player builds at least 1 Room, you get 1 <REED>. In a 3-player game, you also get exactly 1 <REED> before each time you build Rooms."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const H145_CeremonyPlanner_impl = H145_CeremonyPlanner.impl
