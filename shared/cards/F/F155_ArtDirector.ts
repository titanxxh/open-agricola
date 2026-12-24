import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isTravelingPlayersSpaceId } from '../helpers/action-space-categories'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F155_ArtDirector'

const listener: CardListenerRegistration = {
  id: 'F155-art-director-before-traveling-players',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: context => {
    if (!isTravelingPlayersSpaceId(context.space?.id)) return
    return {
      flow: {
        type: 'xor',
        children: [
          gainLeaf(CARD_ID, { food: 1, wood: 1 }),
          gainLeaf(CARD_ID, { food: 1, clay: 1 }),
          gainLeaf(CARD_ID, { food: 1, reed: 1 }),
          gainLeaf(CARD_ID, { food: 1, stone: 1 }),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F155_ArtDirector = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Art Director",
    deck: "F",
    number: 155,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Traveling Players__ accumulation space, you get 1 additional <FOOD> and 1 Building Resource of your choice."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const F155_ArtDirector_impl = F155_ArtDirector.impl
