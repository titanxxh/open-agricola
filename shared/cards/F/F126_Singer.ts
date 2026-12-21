import { defineOccupationCard } from '../card-source'
import type { Resource } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F126_Singer'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const PAIRS: Partial<Resource>[] = BUILDING_RESOURCES.flatMap((first, index) =>
  BUILDING_RESOURCES.slice(index).map(second =>
    first === second ? { [first]: 2 } : { [first]: 1, [second]: 1 }))

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'xor' as const,
      children: PAIRS.map(gain => gainLeaf(CARD_ID, gain)),
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F126_Singer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Singer",
    deck: "F",
    number: 126,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["When you play this card, you immediately get 2 (same or different) Building Resources of your choice."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F126_Singer_impl = F126_Singer.impl
