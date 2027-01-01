import { defineMinorCard } from '../card-source'
import { getMillLevel } from '../../domain/mills'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W040_MillraceSluice'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFieldPhase: (_state, player) => (player.mills ?? []).some(({ cardId }) => getMillLevel(player, cardId) >= 3)
      ? gainLeaf(CARD_ID, { grain: 1 })
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W040_MillraceSluice = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Millrace Sluice",
    deck: "W",
    number: 40,
    category: "CROP_PROVIDER",
    desc: ["At the start of the Field Phase of each Harvest, if you have one or more Mills next to at least 3 Canals, you get exactly 1 <GRAIN>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W040_MillraceSluice_impl = W040_MillraceSluice.impl
