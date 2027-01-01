import { defineMinorCard } from '../card-source'
import { getWateredStables } from '../helpers/watered-stables'
import type { CardImpl } from '../registry'

const CARD_ID = 'W090_UpgradedStable'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      const watered = new Set(getWateredStables(player).map(({ zoneId }) => zoneId))
      for (const zone of zones) if (zone.zoneType === 'stable' && watered.has(zone.id)) zone.capacity += 1
    },
    computeBreedingPlaces: (_state, player) => getWateredStables(player),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W090_UpgradedStable = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Upgraded Stable",
    deck: "W",
    number: 90,
    category: "FARM_PLANNER",
    desc: ["Your <STABLE> with access to water can hold 2 Animals of the same type (instead of 1). Also, these Animals breed if you can accommodate the newborn elsewhere."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W090_UpgradedStable_impl = W090_UpgradedStable.impl
