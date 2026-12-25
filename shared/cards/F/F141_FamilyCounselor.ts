import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getBoardActionSpaceBoard, getBoardColumns } from '../helpers/round-action-topology'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F141_FamilyCounselor'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onAllWorkersPlaced: (state, player) => {
      const adults = player.workers.filter(worker => worker.isActive && !worker.isNewborn)
      if (adults.length < 2) return
      const columns = getBoardColumns(state).filter(column => getBoardActionSpaceBoard(state, column[0]!) === 'main')
      const count = Math.min(4, adults.length)
      const spaces = new Set(columns.slice(count === 2 ? 0 : 1, count === 2 ? 2 : count + 1).flat())
      if (!adults.every(worker => state.actionSpaces.some(space => spaces.has(space.id)
        && space.takenBy.some(ref => ref.playerId === player.id && ref.workerId === worker.id)))) return
      return gainLeaf(CARD_ID, count === 2 ? { food: 1 } : count === 3 ? { grain: 1 } : { vegetable: 1 })
    },
  },
} satisfies CardImpl

export const F141_FamilyCounselor = defineOccupationCard({
  meta: {
    id: "F141_FamilyCounselor",
    name: "Family Counselor",
    deck: "F",
    number: 141,
    category: "CROP_PROVIDER",
    desc: ["At the end of each Work Phase, if all 2/3/4+ of your Adults are on either the 2 left, 3 middle, or 4 rightmost columns of the game board, you get 1 <FOOD>/<GRAIN>/<VEGETABLE>."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F141_FamilyCounselor_impl = F141_FamilyCounselor.impl
