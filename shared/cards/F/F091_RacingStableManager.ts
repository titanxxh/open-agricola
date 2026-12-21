import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { getActionStableConstructions } from '../helpers/construction-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'F091_RacingStableManager'

const listener: CardListenerRegistration = {
  id: 'F091-racing-stable-manager-after-stables',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['stables'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (getActionStableConstructions(context, context.player.id).length === 0) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'plow',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { exactCost: { food: 1 } },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F091_RacingStableManager = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Racing Stable Manager",
    deck: "F",
    number: 91,
    category: "FARM_PLANNER",
    desc: ["Each time you build at least 1 <STABLE>, you can also plow 1 <FIELD> for 1 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F091_RacingStableManager_impl = F091_RacingStableManager.impl
