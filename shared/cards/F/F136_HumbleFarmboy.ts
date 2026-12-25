import { defineOccupationCard } from '../card-source'
import { countCardsInPlay } from '../helpers/cards-in-play'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F136_HumbleFarmboy'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const amount = [1, 3, 6, 9].filter(rounds => 14 - state.round >= rounds).length
      if (amount === 0) return
      return gainLeaf(CARD_ID, { wood: amount })
    },
    computeSharedPostScore: state => {
      const counts = state.players.map(countCardsInPlay)
      const target = Math.min(...counts)
      return state.players
        .filter((_player, index) => counts[index] === target)
        .map(player => ({ playerId: player.id, score: 3 }))
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F136_HumbleFarmboy = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Humble Farmboy",
    deck: "F",
    number: 136,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player with the fewest cards in front of them gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
  },
  impl: cardImpl,
})

export const F136_HumbleFarmboy_impl = F136_HumbleFarmboy.impl
