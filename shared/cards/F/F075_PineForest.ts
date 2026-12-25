import { defineMinorCard } from '../card-source'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F075_PineForest'
const CAPACITY = 5

const cardImpl = {
  effect: {
    id: CARD_ID,
    stageEligibility: { onPreparation: (_state, player) => player.resources.wood === 0 },
    onPreparation: (_state, player, ctx) => {
      if (!ctx?.roundPreparation && player.resources.wood > 0) return
      const storeLeaf = { type: 'leaf' as const, actionId: 'store-on-card', sourceCard: CARD_ID, params: { wood: 1 } }
      if (getStoredResource(player, CARD_ID, 'wood') + 1 < CAPACITY) return storeLeaf
      return {
        type: 'seq',
        children: [
          storeLeaf,
          { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { wood: CAPACITY } },
        ],
      }
    },
    blockedVoluntaryDiscardResources: () => ['wood'],
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F075_PineForest = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Pine Forest",
    deck: "F",
    number: 75,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each Preparation Phase, if you have no <WOOD>, add 1 <WOOD> from the general supply to this card. If there are 5 <WOOD> on it, move the <WOOD> to your supply. You may not discard <WOOD>."],
    cost: {},
  },
  presentation: { counters: ['wood'] },
  impl: cardImpl,
})

export const F075_PineForest_impl = F075_PineForest.impl
