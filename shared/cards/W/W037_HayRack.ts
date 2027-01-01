import { defineMinorCard } from '../card-source'
import { countPastureWater } from '../../domain/canals'
import { getPastureAnimalCounts } from '../../domain/pasture'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W037_HayRack'
const HERD = 3

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFieldPhase: (_state, player) => player.pastures.some(pasture =>
      countPastureWater(player, pasture.tiles ?? []) > 0 && Object.values(getPastureAnimalCounts(pasture)).some(amount => amount >= HERD))
      ? gainLeaf(CARD_ID, { grain: 1 })
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W037_HayRack = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Hay Rack",
    deck: "W",
    number: 37,
    category: "CROP_PROVIDER",
    desc: ["At the start of the Field Phase of each Harvest, if you have at least 3 Animals of the same type in a Pasture with access to water, you get 1 <GRAIN>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W037_HayRack_impl = W037_HayRack.impl
