import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G165_ChessPlayer'

const listener: CardListenerRegistration = {
  id: 'G165-chess-player-before-reed-bank-or-sheep-market',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['reed-bank', 'sheep-market'],
  handler: ({ space }) => ({
    flow: gainLeaf(CARD_ID, space?.id === 'reed-bank' ? { stone: 1 } : { boar: 1 }),
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G165_ChessPlayer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Chess Player",
    deck: "G",
    number: 165,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you use the __Reed Bank__ accumulation space, you also get 1 <STONE>. Each time you use the __Sheep Market__ accumulation space, you also get 1 <PIG>."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G165_ChessPlayer_impl = G165_ChessPlayer.impl
