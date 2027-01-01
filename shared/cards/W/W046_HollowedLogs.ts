import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isWoodAccumulationSpace } from '../helpers/action-space-categories'
import { canStartAfterFee } from '../helpers/granted-action'
import { returnToSpaceLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W046_HollowedLogs'
const FEE = { wood: 1 }
const CANAL = { actionId: 'build-canals', actionContext: { exactCost: { max: 1 } } }

const listener: CardListenerRegistration = {
  id: 'W046-hollowed-logs-immediately-after-wood-space',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actionSpaces: 'all',
  handler: ({ state, player, space, actionHooks }) => {
    if (!isWoodAccumulationSpace(space)) return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, ...CANAL }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: space.id, cost: FEE }),
          { type: 'leaf', ...structuredClone(CANAL), sourceCard: CARD_ID },
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W046_HollowedLogs = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Hollowed Logs",
    deck: "W",
    number: 46,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you use a <WOOD> accumulation space, you can pay exactly 1 <WOOD> to build 1 Canal. If you do, place the <WOOD> on the accumulation space."],
    cost: { food: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W046_HollowedLogs_impl = W046_HollowedLogs.impl
