import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H136_VillageElder'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const amount = [1, 3, 6, 9].filter(rounds => 14 - state.round >= rounds).length
      if (amount === 0) return
      return gainLeaf(CARD_ID, { wood: amount })
    },
    computeSharedPostScore: state => {
      const counts = state.players.map(player => player.improvements.length + player.minorPlayed.length)
      const target = Math.max(...counts)
      return state.players
        .filter((_player, index) => counts[index] === target)
        .map(player => ({ playerId: player.id, score: 3 }))
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H136_VillageElder = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Village Elder",
    deck: "H",
    number: 136,
    category: "POINTS_PROVIDER",
    desc: ["If there are still 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. During scoring, each player with the most Improvements in play gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
  },
  impl: cardImpl,
})

export const H136_VillageElder_impl = H136_VillageElder.impl
