import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { countCanalsLeftInSupply } from '../../domain/canals'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'W058_IrrigationPlan'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const limit = Math.min(14 - state.round, countCanalsLeftInSupply(state))
      if (!limit) return
      const children = Array.from({ length: limit }, (_, index): ActionFlow => {
        const count = index + 1
        return {
          type: 'seq',
          children: [
            payLeaf({ cardId: CARD_ID, cost: { food: count } }),
            futureMeeplesNode({
              cardId: CARD_ID, playerId: player.id, startRound: state.round + 1, count, resources: { canal: 1 },
            }),
          ],
        }
      })
      return children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', optional: true, children }
    },
  },
  listeners: [{
    id: 'W058-irrigation-plan-supply', cardIds: [CARD_ID], actions: ['pay'], phases: ['isDoable'],
    handler: ({ sourceCard, params, state }) => {
      if (sourceCard === CARD_ID && typeof params?.food === 'number' && params.food > countCanalsLeftInSupply(state)) {
        return { doable: false }
      }
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W058_IrrigationPlan = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Irrigation Plan",
    deck: "W",
    number: 58,
    category: "FARM_PLANNER",
    desc: ["Pay any number of <FOOD> and place 1 Canal on each of the next Round spaces, up to the number of <FOOD> paid. At the start of these Rounds, you can build the respective Canal at no cost."],
    cost: {},
    prerequisite: "Play in Round 7 or before",
    maxRound: 7,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W058_IrrigationPlan_impl = W058_IrrigationPlan.impl
