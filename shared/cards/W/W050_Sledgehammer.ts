import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getLogicalFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'W050_Sledgehammer'

const listener: CardListenerRegistration = {
  id: 'W050-sledgehammer-after-fruit-utilization',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: ['fruit-utilization'],
  handler: () => ({
    sourceCard: CARD_ID,
    flow: { type: 'leaf', actionId: 'sow', sourceCard: CARD_ID, optional: true },
  }),
}

const cardImpl = {
  prerequisiteCheck: player => getLogicalFields(player).some(({ slots }) =>
    slots.some(({ stack }) => stack?.kind === 'grain' || stack?.kind === 'vegetable')),
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W050_Sledgehammer = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Sledgehammer",
    deck: "W",
    number: 50,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time after you use the __Fruit Utilization__ action space, you can also take a __Sow__ action."],
    cost: { food: 1 },
    prerequisite: "1 Grain Field or 1 Vegetable Field",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W050_Sledgehammer_impl = W050_Sledgehammer.impl
