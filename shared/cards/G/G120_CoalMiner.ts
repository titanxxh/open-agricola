import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G120_CoalMiner'

const listener: CardListenerRegistration = {
  id: 'G120-coal-miner-before-stone-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: context => {
    if ((context.space?.gainPerRound?.stone ?? 0) <= 0) return
    return { flow: gainLeaf(CARD_ID, { wood: 1, clay: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G120_CoalMiner = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Coal Miner",
    deck: "G",
    number: 120,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you also get 1 <WOOD> and 1 <CLAY>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G120_CoalMiner_impl = G120_CoalMiner.impl
