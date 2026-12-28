import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { familySize } from '../../domain/player'
import type { CardImpl } from '../registry'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'

const CARD_ID = 'E106_EmergencySeller'

const SELL = 'card_E106_EmergencySeller_sell'
const SALES = [{ wood: 1 }, { clay: 1 }, { reed: 1 }, { stone: 1 }]
const FOOD = [2, 2, 3, 3]

const sale = (remaining: number): ActionFlow => ({
  type: 'xor',
  optional: true,
  children: SALES.map((params, index) => ({
    type: 'seq',
    children: [
      { type: 'leaf', actionId: 'pay', sourceCard: CARD_ID, params },
      { type: 'leaf', actionId: 'gain', sourceCard: CARD_ID, params: { food: FOOD[index] } },
      ...(remaining > 1 ? [{ type: 'leaf' as const, actionId: SELL, sourceCard: CARD_ID, params: { remaining: remaining - 1 } }] : []),
    ],
  })),
})

registerAdHocAction({
  id: SELL,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ params }) => {
    const remaining = typeof params?.remaining === 'number' ? params.remaining : 0
    return remaining > 0 ? { type: 'flow', flow: sale(remaining) } : { type: 'ok' }
  },
})

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (_state, player) => {
    const people = familySize(player)
    return people > 0 ? sale(people) : undefined
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E106_EmergencySeller = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Emergency Seller',
    deck: 'E',
    number: 106,
    category: 'FOOD_PROVIDER',
    desc: [
        'When you play this card, you can immediately turn as many building resources into <FOOD> as you have people:',
        '<WOOD>/<CLAY> <ARROW> 2 <FOOD>',
        '<REED>/<STONE> <ARROW> 3 <FOOD>',
      ],
    players: '1+',
    waresSalesmanGains: [{ wood: 1, reed: 1 }, { clay: 1, reed: 1 }, { reed: 2 }, { stone: 1, reed: 1 }],
  },
  impl: cardImpl,
})

export const E106_EmergencySeller_impl = E106_EmergencySeller.impl
