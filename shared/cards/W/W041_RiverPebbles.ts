import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardListenerRegistration } from '../card-listeners'
import { countCanalsBuilt } from '../helpers/canal-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'W041_RiverPebbles'

const listener: CardListenerRegistration = {
  id: 'W041-river-pebbles-after-canals',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['build-canals'],
  handler: context => {
    const { player, state } = context
    const round = state.round + 3
    if (round > 14 || countCanalsBuilt(context) === 0) return
    return {
      sourceCard: CARD_ID,
      flow: futureMeeplesNode({ cardId: CARD_ID, playerId: player.id, entries: [{ round, resources: { stone: 1 } }] }),
    }
  },
}

const cardImpl = {
  prerequisiteCheck: player => (player.canals?.length ?? 0) >= 2,
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W041_RiverPebbles = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "River Pebbles",
    deck: "W",
    number: 41,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you build 1 or more Canals, add 3 to the current Round and place 1 <STONE> on the corresponding Round space. At the start of that Round, you get the <STONE>."],
    cost: {},
    prerequisite: "2 Canal tokens",
    requiresIrrigation: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const W041_RiverPebbles_impl = W041_RiverPebbles.impl
