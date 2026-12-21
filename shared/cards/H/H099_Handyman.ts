import { defineOccupationCard } from '../card-source'
import { getAvailableStableSupplyCount, getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { inactiveWorkersInSupply } from '../../domain/player'
import type { CardImpl } from '../registry'

const CARD_ID = 'H099_Handyman'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (state, player) => {
      const left = getOwnOrdinaryFenceReserveCount(player)
        + getAvailableStableSupplyCount(state, player)
        + inactiveWorkersInSupply(player).length
      return Math.max(0, 5 - left)
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H099_Handyman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Handyman",
    deck: "H",
    number: 99,
    category: "POINTS_PROVIDER",
    desc: ["Play this card in Round 10 or before. During scoring, if you have a total of 0/1/2/3/4 <FENCE>, <STABLE>, and People left in your supply, you get 5/4/3/2/1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    maxRound: 10,
  },
  impl: cardImpl,
})

export const H099_Handyman_impl = H099_Handyman.impl
