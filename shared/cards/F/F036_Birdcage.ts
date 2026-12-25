import { defineMinorCard } from '../card-source'
import { getStoredResource } from '../helpers/card-storage'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F036_Birdcage'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvest: (_state, player) => {
      if (player.resources.food < 1) return
      return {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: { food: 1 } }),
          { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 1 } },
        ],
      }
    },
    computeBonusScore: (_state, player) => getStoredResource(player, CARD_ID, 'food'),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F036_Birdcage = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Birdcage",
    deck: "F",
    number: 36,
    category: "POINTS_PROVIDER",
    desc: ["Each Harvest, you can move 1 <FOOD> from your supply to this card. During scoring, you get 1 <SCORE> for each <FOOD> on this card. You may not keep any Animals in your House."],
    cost: { wood: 2 },
    extraVp: true,
    blocksHouseAnimalZones: true,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const F036_Birdcage_impl = F036_Birdcage.impl
