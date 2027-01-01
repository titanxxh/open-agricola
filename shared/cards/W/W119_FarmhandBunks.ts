import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isMillSpace } from '../helpers/action-space-categories'
import { registerHandDiscard } from '../helpers/hand-discard'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W119_FarmhandBunks'
const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const { canDiscard, discardLeaf } = registerHandDiscard(CARD_ID, ['occupation'])

const listener: CardListenerRegistration = {
  id: 'W119-farmhand-bunks-before-mill-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ space, player }) => {
    if (!isMillSpace(space) || !canDiscard(player)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          discardLeaf(),
          { type: 'xor', children: BUILDING_RESOURCES.map(resource => gainLeaf(CARD_ID, { [resource]: 1 })) },
          gainLeaf(CARD_ID, { cider: 1 }),
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W119_FarmhandBunks = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Farmhand Bunks",
    deck: "W",
    number: 119,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use a Mill action space, you can discard 1 Occupation from your hand to immediately get 1 Building Resource of your choice and 1 <CIDER>."],
    cost: { food: 2 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W119_FarmhandBunks_impl = W119_FarmhandBunks.impl
