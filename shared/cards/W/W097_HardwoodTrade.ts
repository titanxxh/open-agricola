import { defineMinorCard } from '../card-source'
import type { ActionFlow, FruitTree } from '../../contract/types'
import { isFullGrown } from '../../domain/fruit-trees'
import type { CardListenerRegistration } from '../card-listeners'
import { getCutFruitTrees } from '../helpers/fruit-tree-events'
import { payGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W097_HardwoodTrade'
const RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const
const PAIRS = RESOURCES.flatMap((first, index) => RESOURCES.slice(index + 1).map(second => ({ [first]: 1, [second]: 1 })))

const trade = ({ wood }: FruitTree): ActionFlow => ({
  type: 'xor',
  optional: true,
  children: PAIRS.map(gain => ({ ...payGainFlow({ cardId: CARD_ID, cost: { wood }, gain }), optional: false })),
})

const listener: CardListenerRegistration = {
  id: 'W097-hardwood-trade-after-cut',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actions: ['receive'],
  handler: context => {
    const trades = getCutFruitTrees(context).filter(tree => isFullGrown(context.player, tree)).map(trade)
    return trades.length > 0 ? { flow: { type: 'seq', children: trades }, sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W097_HardwoodTrade = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Hardwood Trade",
    deck: "W",
    number: 97,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you cut down a level-4 Fruit Tree, you can immediately exchange all of the <WOOD> from the Fruit Tree for 2 different Building Resources of your choice."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W097_HardwoodTrade_impl = W097_HardwoodTrade.impl
