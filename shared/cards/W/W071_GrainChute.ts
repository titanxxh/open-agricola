import { defineMinorCard } from '../card-source'
import { getNextConnectedPositions } from '../../domain/farmyard-geometry'
import { getFarmyardFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'W071_GrainChute'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const mills = player.mills ?? []
      return mills.length > 0 ? getNextConnectedPositions(getFarmyardFields(player), mills).length : 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W071_GrainChute = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Grain Chute",
    deck: "W",
    number: 71,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each <FIELD> tile that is adjacent to at least 1 Mill."],
    cost: { wood: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W071_GrainChute_impl = W071_GrainChute.impl
