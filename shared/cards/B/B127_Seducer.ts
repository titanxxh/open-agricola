import { defineOccupationCard } from '../card-source'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { canStartAfterFee } from '../helpers/granted-action'

const CARD_ID = 'B127_Seducer'
const FEE = { stone: 1, grain: 1, vegetable: 1, sheep: 1 }
const GROWTH_CONTEXT = { skipRoomCheck: true }

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (state, player, _payment, ctx) => {
    if (state.round < 5) return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, actionId: 'family-growth', actionContext: GROWTH_CONTEXT }, state, player, ctx?.actionHooks)) return
    return {
      type: 'seq' as const,
      optional: true,
      children: [
        payLeaf({ cardId: CARD_ID, cost: FEE }),
        {
          type: 'leaf' as const,
          actionId: 'family-growth',
          sourceCard: CARD_ID,
          actionContext: GROWTH_CONTEXT,
        },
      ],
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B127_Seducer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Seducer',
    deck: 'B',
    number: 127,
    category: 'FARM_PLANNER',
    desc: ['When you play this card in round 5 or later, you can immediately pay 1 <STONE>, 1 <GRAIN>, 1 <VEGETABLE>, and 1 <SHEEP> to take a __Family Growth Even without Room__ action.'],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const B127_Seducer_impl = B127_Seducer.impl
