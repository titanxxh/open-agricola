import { defineMinorCard } from '../card-source'
import { countPastureWater } from '../../domain/canals'
import type { CardImpl } from '../registry'

const CARD_ID = 'W099_SharedOasis'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      const [pasture, ...others] = player.pastures
      if (!pasture || others.length > 0 || countPastureWater(player, pasture.tiles ?? []) === 0) return
      for (const zone of zones) {
        if (zone.zoneType !== 'pasture') continue
        zone.allowedAnimalType = null
        zone.maxAnimalTypes = 2
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W099_SharedOasis = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Shared Oasis",
    deck: "W",
    number: 99,
    category: "FARM_PLANNER",
    desc: ["As long as you have only one Pasture and it has access to water, you can hold 2 different Animal types in it."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W099_SharedOasis_impl = W099_SharedOasis.impl
