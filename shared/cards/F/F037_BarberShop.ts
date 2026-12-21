import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import { harvestRounds } from '../../session/state-constants'

const CARD_ID = 'F037_BarberShop'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state) => {
      const remainingHarvests = harvestRounds.filter((round) => round >= state.round).length
      if (remainingHarvests <= 0) return
      return bonusVpLeaf(CARD_ID, remainingHarvests)
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F037_BarberShop = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Barber Shop",
    deck: "F",
    number: 37,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <SCORE> for each remaining Harvest."],
    cost: { wood: 3, reed: 1 },
    extraVp: true,
  },
  impl: cardImpl,
})

export const F037_BarberShop_impl = F037_BarberShop.impl
