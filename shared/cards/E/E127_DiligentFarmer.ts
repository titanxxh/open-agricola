import { defineOccupationCard } from '../card-source'
import { Scoring } from '../../domain'
import type { CardImpl } from '../registry'

const CARD_ID = 'E127_DiligentFarmer'

const MAX_SCORE_CATEGORIES = [
  'fields', 'pastures', 'grains', 'vegetables',
  'sheeps', 'boars', 'cattles', 'stables',
]
const FREE_SINGLE_ROOM_CONTEXT = {
  targetFarmPolicy: 'own',
  maxRooms: 1,
  exactCost: { max: 1 },
  trueAction: false,
  cancelPolicy: 'forbidCancel',
}

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (state, player) => {
    const scores = Scoring.computeAll(state)
    const playerScore = scores.find((s) => s.playerId === player.id)
    if (!playerScore) return

    let maxCount = 0
    for (const cat of playerScore.categories) {
      if (!MAX_SCORE_CATEGORIES.includes(cat.key)) continue
      if (cat.total >= 4) {
        maxCount += 1
      }
    }

    if (maxCount < 3) return

    return {
      type: 'seq',
      optional: true,
      children: [
        {
          type: 'leaf',
          actionId: 'construct',
          sourceCard: CARD_ID,
          actionContext: FREE_SINGLE_ROOM_CONTEXT,
        },
      ],
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E127_DiligentFarmer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Diligent Farmer',
    deck: 'E',
    number: 127,
    category: 'FARM_PLANNER',
    desc: ['When you play this card, if you would score the maximum 4 points in 3 scoring categories (including fenced <STABLE>), you can extend your house by 1 room at no cost.'],
    players: '3+',
  },
  impl: cardImpl,
})

export const E127_DiligentFarmer_impl = E127_DiligentFarmer.impl
