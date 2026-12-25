import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { roomFoodMarkers } from '../helpers/room-food-markers'
import type { CardImpl } from '../registry'

const CARD_ID = 'F039_Cookies'

const rooms = roomFoodMarkers(CARD_ID, 'may-pay')

const listener: CardListenerRegistration = {
  id: 'F039-cookies-after-bake',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['bake-bread'],
  handler: context => {
    const grain = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.gained.food ?? 0) > 0)
      .reduce((sum, event) => sum + (event.paid.grain ?? 0), 0)
    const flow = rooms.flow(context.player, grain)
    return flow ? { flow, sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener, rooms.listener],
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => rooms.score(player),
    getStatePresentation: rooms.presentation,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F039_Cookies = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Cookies",
    deck: "F",
    number: 39,
    category: "POINTS_PROVIDER",
    desc: ["For each <GRAIN> that you bake, you can place 1 <FOOD> from your supply in a Room without <FOOD>, irretrievably. During scoring, you get 1 <SCORE> for each such <FOOD>."],
    cost: {},
    extraVp: true,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
  },
  impl: cardImpl,
})

export const F039_Cookies_impl = F039_Cookies.impl
