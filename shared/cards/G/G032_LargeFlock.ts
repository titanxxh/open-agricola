import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import { harvestRounds } from '../../contract/state-constants'

const CARD_ID = 'G032_LargeFlock'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state) => {
      const harvestsLeft = harvestRounds.filter(round => round >= state.round).length
      if (harvestsLeft <= 0) return
      return bonusVpLeaf(CARD_ID, harvestsLeft)
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G032_LargeFlock = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Large Flock",
    deck: "G",
    number: 32,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <SCORE> for each complete Harvest left to play."],
    cost: { reed: 1 },
    extraVp: true,
    prerequisite: "4 Sheep",
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const G032_LargeFlock_impl = G032_LargeFlock.impl
