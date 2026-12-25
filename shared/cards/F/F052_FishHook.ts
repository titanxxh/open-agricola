import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { createPartialTakeFromSpaceLeaf } from '../helpers/partial-take'
import { getAdjacentBoardActionSpaceIds } from '../helpers/round-action-topology'
import type { CardImpl } from '../registry'

const CARD_ID = 'F052_FishHook'
const listener: CardListenerRegistration = {
  id: 'F052-fish-hook-before-adjacent-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ state, space }) => {
    if (!getAdjacentBoardActionSpaceIds(state, 'fishing').includes(space.id)) return
    const food = state.actionSpaces.find(entry => entry.id === 'fishing')?.resources.food ?? 0
    if (food < 1) return
    return {
      flow: {
        ...createPartialTakeFromSpaceLeaf({ sourceCard: CARD_ID, targetSpaceId: 'fishing', resource: 'food' }),
        optional: true,
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F052_FishHook = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fish Hook",
    deck: "F",
    number: 52,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before each time you use an action space orthogonally adjacent to the __Fishing__ accumulation space, you can take 1 <FOOD> from __Fishing__, if there is any."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const F052_FishHook_impl = F052_FishHook.impl
