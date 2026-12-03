import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'E003_TeaTime'

const cardImpl = {
  prerequisiteCheck: (player, state) => {
    if (!state) return true
    const space = state.actionSpaces.find((s) => s.id === 'grain-utilization')
    if (!space) return false
    return space.takenBy.some((t) => t.playerId === player.id)
  },
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const space = state.actionSpaces.find((s) => s.id === 'grain-utilization')
      const ref = space?.takenBy.find((t) => t.playerId === player.id)
      if (!ref) return
      return {
        type: 'leaf', actionId: 'recall-placed-worker', sourceCard: CARD_ID,
        params: { workerId: ref.workerId, noOpIfMissing: true },
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E003_TeaTime = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Tea Time',
    deck: 'E',
    number: 3,
    category: 'PASSING_-_ACTION_-_FARMYARD',
    desc: ['Immediately return your person on the __Grain Utilization__ action space home; you can place it again later this round.'],
    cost: { food: 1 },
    passing: true,
    prerequisite: 'Own Person on Grain Utilization',
  },
  impl: cardImpl,
})

export const E003_TeaTime_impl = E003_TeaTime.impl
