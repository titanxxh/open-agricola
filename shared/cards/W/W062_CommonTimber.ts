import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W062_CommonTimber'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: ({ players }, player) => {
      const wood = gainLeaf(CARD_ID, { wood: 3 })
      const left = players[(players.findIndex(({ id }) => id === player.id) + 1) % players.length]!
      if (left.id === player.id) return wood
      return {
        type: 'seq',
        children: [wood, {
          type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, targetPlayerId: left.id, optional: true,
          actionContext: { exactCost: { max: 1 } },
        }],
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W062_CommonTimber = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Common Timber",
    deck: "W",
    number: 62,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get 3 <WOOD>. The player to your left can immediately build 1 Canal at no cost."],
    cost: { food: 1 },
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W062_CommonTimber_impl = W062_CommonTimber.impl
