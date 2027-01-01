import { defineMinorCard } from '../card-source'
import { countTileWater } from '../../domain/canals'
import type { CardListenerRegistration } from '../card-listeners'
import { getActionStableConstructions } from '../helpers/construction-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'W052_Drainage'

const listener: CardListenerRegistration = {
  id: 'W052-drainage-after-stables',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['stables'],
  handler: context => {
    const watered = getActionStableConstructions(context).filter(tile => countTileWater(context.player, tile) > 0).length
    return watered === 0 ? undefined : {
      sourceCard: CARD_ID,
      flow: { type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max: watered } } },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W052_Drainage = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Drainage",
    deck: "W",
    number: 52,
    category: "FARM_PLANNER",
    desc: ["Each time after you build a <STABLE> on a Farmyard space with access to water, you can also build 1 Canal at no cost."],
    cost: { clay: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W052_Drainage_impl = W052_Drainage.impl
