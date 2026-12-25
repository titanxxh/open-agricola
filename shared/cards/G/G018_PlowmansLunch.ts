import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'G018_PlowmansLunch'
const listener: CardListenerRegistration = {
  id: 'G018-plowmans-lunch-after-bake',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['bake-bread'],
  handler: () => ({
    flow: {
      type: 'leaf',
      actionId: 'plow',
      optional: true,
      sourceCard: CARD_ID,
      actionContext: { exactCost: { food: 1 } },
    },
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G018_PlowmansLunch = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Plowman's Lunch",
    deck: "G",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Each time you take a __Bake Bread__ action, you can pay 1 <FOOD> to plow a <FIELD>."],
    altCosts: [{ vegetable: 1 }, { grain: 2 }],
    vp: 1,
  },
  impl: cardImpl,
})

export const G018_PlowmansLunch_impl = G018_PlowmansLunch.impl
