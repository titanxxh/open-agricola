import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G076_MangroveTree'
const listener: CardListenerRegistration = {
  id: 'G076-mangrove-tree-before-placing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['reed-bank', 'fishing'],
  requiresNewPlacement: true,
  handler: () => ({ flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G076_MangroveTree = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Mangrove Tree",
    deck: "G",
    number: 76,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you place a Person on the __Reed Bank__ or __Fishing__ accumulation space, you also get 1 <WOOD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
  },
  impl: cardImpl,
})

export const G076_MangroveTree_impl = G076_MangroveTree.impl
