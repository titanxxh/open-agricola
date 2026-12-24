import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G066_Bonanza'

const listener: CardListenerRegistration = {
  id: 'G066-bonanza-before-stone-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: context => {
    if ((context.space?.gainPerRound?.stone ?? 0) <= 0) return
    return { flow: gainLeaf(CARD_ID, { grain: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G066_Bonanza = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Bonanza",
    deck: "G",
    number: 66,
    category: "CROP_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you also get 1 <GRAIN>."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
  },
  impl: cardImpl,
})

export const G066_Bonanza_impl = G066_Bonanza.impl
