import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { playerHasCardCapability } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'G072_MyCabbage'

const cardImpl = {
  prerequisiteCheck: player => playerHasCardCapability(player, 'potteryIdentity', { asType: 'major' }),
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = Math.min(2, 14 - state.round)
      if (count <= 0) return
      return futureMeeplesNode({
        cardId: CARD_ID,
        playerId: player.id,
        startRound: state.round + 1,
        count,
        resources: { vegetable: 1 },
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G072_MyCabbage = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "My Cabbage",
    deck: "G",
    number: 72,
    category: "CROP_PROVIDER",
    desc: ["Place 1 <VEGETABLE> on each of the next 2 Round spaces. At the start of these Rounds, you get the <VEGETABLE>."],
    cost: { clay: 1 },
    vp: 1,
    prerequisite: "Pottery Major Improvement",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G072_MyCabbage_impl = G072_MyCabbage.impl
