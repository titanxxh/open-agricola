import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { isUnconditionalSow } from '../../actions/effects/sow'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'W042_PrototypeSower'

const listener: CardListenerRegistration = {
  id: 'W042-prototype-sower-after-sow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['sow'],
  requiresTrueAction: true,
  handler: ({ state, player, actionContext, ownActionEvents, actionEvents }) => {
    if (!isUnconditionalSow(actionContext, player)) return
    const planted = createEventQuery(ownActionEvents ?? actionEvents ?? []).has('farm.sown', ({ sows }) =>
      sows.some(({ crop, location }) => crop === 'vegetable' && location.kind === 'field' && location.playerId === player.id))
    if (!planted) return
    return {
      sourceCard: CARD_ID,
      flow: futureMeeplesNode({ cardId: CARD_ID, playerId: player.id, startRound: state.round + 1, count: 1, resources: { fruit: 1 } }),
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W042_PrototypeSower = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Prototype Sower",
    deck: "W",
    number: 42,
    category: "CROP_PROVIDER",
    desc: ["Each time you use an unconditional __Sow__ action to plant <VEGETABLE>, place 1 <FRUIT> from the general supply on the next Round space. At the start of that Round, you get the <FRUIT>."],
    cost: { wood: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const W042_PrototypeSower_impl = W042_PrototypeSower.impl
