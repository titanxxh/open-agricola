import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H011_ShepherdsPipe'
const EXTRA_SHEEP: Partial<Record<string, number>> = { pasture: 2, stable: 1 }

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (_player, zones) => {
      for (const zone of zones) {
        const extra = EXTRA_SHEEP[zone.zoneType]
        if (extra) zone.reservedCapacity = { ...zone.reservedCapacity, sheep: (zone.reservedCapacity?.sheep ?? 0) + extra }
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H011_ShepherdsPipe = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Shepherd’s Pipe",
    deck: "H",
    number: 11,
    category: "FARM_PLANNER",
    desc: ["You can hold up to 2 additional <SHEEP> in each Pasture containing <SHEEP> (with or without a <STABLE>). You can keep up to 2 <SHEEP> in each unfenced <STABLE>."],
    cost: {},
    prerequisite: "1 Sheep",
  },
  impl: cardImpl,
})

export const H011_ShepherdsPipe_impl = H011_ShepherdsPipe.impl
