import { defineMinorCard } from '../card-source'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F077_Brickyard'
const CAPACITY = 4

const cardImpl = {
  effect: {
    id: CARD_ID,
    stageEligibility: { onPreparation: (_state, player) => player.resources.clay === 0 },
    onPreparation: (_state, player, ctx) => {
      if (!ctx?.roundPreparation && player.resources.clay > 0) return
      const storeLeaf = { type: 'leaf' as const, actionId: 'store-on-card', sourceCard: CARD_ID, params: { clay: 1 } }
      if (getStoredResource(player, CARD_ID, 'clay') + 1 < CAPACITY) return storeLeaf
      return {
        type: 'seq',
        children: [
          storeLeaf,
          { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { clay: CAPACITY } },
        ],
      }
    },
    blockedVoluntaryDiscardResources: () => ['clay'],
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F077_Brickyard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Brickyard",
    deck: "F",
    number: 77,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each Preparation Phase, if you have no <CLAY>, add 1 <CLAY> from the general supply to this card. If there are 4 <CLAY> on it, move the <CLAY> to your supply. You may not discard <CLAY>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  presentation: { counters: ['clay'] },
  impl: cardImpl,
})

export const F077_Brickyard_impl = F077_Brickyard.impl
