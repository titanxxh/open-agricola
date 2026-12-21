import { defineOccupationCard } from '../card-source'
import type { TradeModifier } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'F116_Stonepiler'

const stoneForWood = (wood: number, max: number): TradeModifier => ({
  type: 'trade',
  cardId: CARD_ID,
  appliesTo: ['fencing', 'stables'],
  from: { stone: 1 },
  to: { wood },
  scope: 'action',
  max,
})

const cardImpl = {
  modifiers: [stoneForWood(2, 8), stoneForWood(1, 1)],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F116_Stonepiler = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Stonepiler",
    deck: "F",
    number: 116,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you build <FENCE> or <STABLE>, you can pay some or all of the cost in <STONE> with each <STONE> being worth 2 <WOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F116_Stonepiler_impl = F116_Stonepiler.impl
