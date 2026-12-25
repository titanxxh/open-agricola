import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAdjacentBoardActionSpaceIds } from '../helpers/round-action-topology'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F051_Necklace'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBeforeReturnHome: (state, player) => {
      const occupied = state.actionSpaces.flatMap(s => s.takenBy
        .filter(w => w.playerId === player.id)
        .map(w => ({ space: s.id, worker: w.workerId })))
      for (const first of occupied) {
        const adjacent = getAdjacentBoardActionSpaceIds(state, first.space)
        if (occupied.some(other => other.worker !== first.worker && adjacent.includes(other.space)))
          return gainLeaf(CARD_ID, { food: 1 })
      }
    },
  },
} satisfies CardImpl

export const F051_Necklace = defineMinorCard({
  meta: {
    id: "F051_Necklace",
    name: "Necklace",
    deck: "F",
    number: 51,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before each Returning Home Phase, if 2 of your People occupy 2 orthogonally adjacent action spaces, you get 1 <FOOD>."],
    cost: { stone: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const F051_Necklace_impl = F051_Necklace.impl
