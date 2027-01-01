import { defineMinorCard } from '../card-source'
import { payGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W085_FreshProduceStall'
const TRADES = { grain: ['vegetable', 'fruit'], fruit: ['grain', 'vegetable'] } as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onWorkStart: (_state, player) => {
      const children = (['grain', 'fruit'] as const).filter(paid => player.resources[paid])
        .flatMap(paid => TRADES[paid].map(good => ({ ...payGainFlow({ cardId: CARD_ID, cost: { [paid]: 1 }, gain: { [good]: 1 } }), optional: false })))
      return children.length > 0 ? { type: 'xor', optional: true, children } : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W085_FreshProduceStall = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fresh Produce Stall",
    deck: "W",
    number: 85,
    category: "CROP_PROVIDER",
    desc: ["At the start of each Work Phase, you can use this card to exchange exactly 1 Good as follows:", "<GRAIN> <ARROW-1X> <VEGETABLE>/<FRUIT>", "<FRUIT> <ARROW-1X> <GRAIN>/<VEGETABLE>"],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W085_FreshProduceStall_impl = W085_FreshProduceStall.impl
