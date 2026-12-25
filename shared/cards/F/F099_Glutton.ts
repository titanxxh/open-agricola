import { defineOccupationCard } from '../card-source'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F099_Glutton'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvestFeedingPhase: (state, player) => {
      const max = Math.min(6, Math.floor(player.resources.food / 3))
      if (state.round !== 14 || max === 0) return
      return {
        type: 'xor',
        optional: true,
        children: Array.from({ length: max }, (_, index) =>
          payGainActionFlow({ cardId: CARD_ID, cost: { food: 3 * (index + 1) }, gain: { score: index + 1 } })),
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F099_Glutton = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Glutton",
    deck: "F",
    number: 99,
    category: "POINTS_PROVIDER",
    desc: ["Immediately after the Feeding Phase of the last Harvest, you can buy up to 6 <SCORE> for 3 <FOOD> each."],
    cost: {},
    extraVp: true,
    players: "1+",
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const F099_Glutton_impl = F099_Glutton.impl
