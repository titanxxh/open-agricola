import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F121_TileMaker'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const amount = [1, 3, 6, 9].filter(rounds => 14 - state.round >= rounds).length
      if (amount === 0) return
      return gainLeaf(CARD_ID, { clay: amount })
    },
    computeSharedPostScore: state => state.players
      .filter(player => player.houseType === 'clay')
      .map(player => ({ playerId: player.id, score: 2 })),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F121_TileMaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Tile Maker",
    deck: "F",
    number: 121,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <CLAY>. During scoring, each player who then lives in a Clay House gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
  },
  impl: cardImpl,
})

export const F121_TileMaker_impl = F121_TileMaker.impl
