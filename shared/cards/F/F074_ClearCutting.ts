import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F074_ClearCutting'
const listener: CardListenerRegistration = {
  id: 'F074-clear-cutting-after-plow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['plow'],
  handler: context => {
    const wood = getActionFarmOperations(context)
      ?.reduce((count, operation) => count + (operation.kind === 'plow' ? operation.positions.length : 0), 0) ?? 0
    if (wood === 0) return
    return { flow: gainLeaf(CARD_ID, { wood }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F074_ClearCutting = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clear Cutting",
    deck: "F",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you plow, you get 1 <WOOD> for each newly plowed <FIELD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
  },
  impl: cardImpl,
})

export const F074_ClearCutting_impl = F074_ClearCutting.impl
