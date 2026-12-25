import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isAccumulationSpace } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F137_WheelbarrowPusher'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const listener: CardListenerRegistration = {
  id: 'F137-wheelbarrow-pusher-before-accumulation-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ state, space }) => {
    if (!isAccumulationSpace(space)) return
    if (BUILDING_RESOURCES.reduce((sum, resource) => sum + (space.resources[resource] ?? 0), 0) !== 1) return
    const materials = BUILDING_RESOURCES.map(resource => gainLeaf(CARD_ID, { [resource]: 1 }))
    const food = gainLeaf(CARD_ID, { food: 1 })
    return {
      flow: state.players.length >= 4
        ? { type: 'seq', children: [food, { type: 'xor', children: materials }] }
        : { type: 'xor', children: [...materials, food] },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F137_WheelbarrowPusher = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Wheelbarrow Pusher",
    deck: "F",
    number: 137,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use an accumulation space containing exactly 1 Building Resource, you get 1 additional Building Resource of your choice or 1 <FOOD>. With 4+ players, you get both."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const F137_WheelbarrowPusher_impl = F137_WheelbarrowPusher.impl
