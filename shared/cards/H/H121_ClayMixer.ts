import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H121_ClayMixer'

const listener: CardListenerRegistration = {
  id: 'H121-clay-mixer-before-clay-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: context => {
    if ((context.space?.gainPerRound?.clay ?? 0) <= 0) return
    return { flow: gainLeaf(CARD_ID, { clay: 2 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H121_ClayMixer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Clay Mixer",
    deck: "H",
    number: 121,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <CLAY> accumulation space, you get 2 additional <CLAY>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H121_ClayMixer_impl = H121_ClayMixer.impl
