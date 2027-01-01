import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { countCanalsBuilt } from '../helpers/canal-events'
import { collectCardsAs } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'W026_Ditch'

const listener: CardListenerRegistration = {
  id: 'W026-ditch-immediately-after-canals',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actions: ['build-canals'],
  handler: context => {
    if (context.sourceCard === CARD_ID || countCanalsBuilt(context) === 0) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true,
        actionContext: { exactCost: { food: 1, max: 1 } },
      },
    }
  },
}

const cardImpl = {
  prerequisiteCheck: player => collectCardsAs(player, 'minor').length >= 1,
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W026_Ditch = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Ditch",
    deck: "W",
    number: 26,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you build 1 or more Canals, you can build 1 additional Canal for 1 <FOOD>."],
    cost: { clay: 2 },
    vp: 1,
    prerequisite: "1 Minor Improvement",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W026_Ditch_impl = W026_Ditch.impl
