import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G099_StoneBaron'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const amount = [6, 9].filter(rounds => 14 - state.round >= rounds).length
      if (amount === 0) return
      return gainLeaf(CARD_ID, { stone: amount })
    },
    computeSharedPostScore: state => state.players
      .filter(player => player.houseType === 'stone')
      .map(player => ({ playerId: player.id, score: 2 })),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G099_StoneBaron = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Stone Baron",
    deck: "G",
    number: 99,
    category: "POINTS_PROVIDER",
    desc: ["If there are 6 or 9 complete Rounds left to play, you immediately get 1 or 2 <STONE>, respectively. During scoring, each player with a Stone House gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
  },
  impl: cardImpl,
})

export const G099_StoneBaron_impl = G099_StoneBaron.impl
