import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { registerHandDiscard } from '../helpers/hand-discard'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W127_MastersEndorsement'

const { canDiscard, discardLeaf } = registerHandDiscard(CARD_ID, ['minor'])

const listener: CardListenerRegistration = {
  id: 'W127-masters-endorsement-before-fruit-seeds',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fruit-seeds'],
  handler: ({ player }) => canDiscard(player)
    ? { sourceCard: CARD_ID, flow: { type: 'seq', optional: true, children: [discardLeaf(), bonusVpLeaf(CARD_ID)] } }
    : undefined,
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W127_MastersEndorsement = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Master's Endorsement",
    deck: "W",
    number: 127,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use the __Fruit Seeds__ action space, you can discard 1 Minor Improvement from your hand to immediately get 1 <SCORE>."],
    cost: {},
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W127_MastersEndorsement_impl = W127_MastersEndorsement.impl
