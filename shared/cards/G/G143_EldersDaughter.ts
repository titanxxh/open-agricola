import { defineOccupationCard } from '../card-source'
import { collectCardsAs } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G143_EldersDaughter'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const amount = [1, 3, 6, 9].filter(rounds => 14 - state.round >= rounds).length
      if (amount === 0) return
      return gainLeaf(CARD_ID, { clay: amount })
    },
    computeSharedPostScore: state => {
      const counts = state.players.map(player => collectCardsAs(player, 'major').length)
      const target = Math.max(...counts)
      return state.players
        .filter((_player, index) => counts[index] === target)
        .map(player => ({ playerId: player.id, score: 3 }))
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G143_EldersDaughter = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Elder's Daughter",
    deck: "G",
    number: 143,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <CLAY>. During scoring, each player with the most Major Improvements gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
  },
  impl: cardImpl,
})

export const G143_EldersDaughter_impl = G143_EldersDaughter.impl
