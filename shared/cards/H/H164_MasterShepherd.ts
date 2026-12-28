import { defineOccupationCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'H164_MasterShepherd'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = Math.min(3, 14 - state.round)
      if (count <= 0) return
      return futureMeeplesNode({
        cardId: CARD_ID,
        playerId: player.id,
        startRound: state.round + 1,
        count,
        resources: { sheep: 1 },
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H164_MasterShepherd = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Master Shepherd",
    deck: "H",
    number: 164,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Place 1 <SHEEP> on each of the next 3 Round spaces. At the start of these Rounds, you get the <SHEEP>."],
    cost: {},
    players: "4+",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const H164_MasterShepherd_impl = H164_MasterShepherd.impl
