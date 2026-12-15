import { defineMinorCard } from '../card-source'
import { countUnusedFarmyardSpaces } from '../../domain/farmyard-usage'
import type { CardImpl } from '../registry'

const CARD_ID = 'D037_Sculpture'

const cardImpl = {
  prerequisiteCheck: (player, state) => {
    if (!state) return true
    const roundsLeft = Math.max(0, 14 - state.round)
    return roundsLeft > countUnusedFarmyardSpaces(player)
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D037_Sculpture = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Sculpture',
    deck: 'D',
    number: 37,
    category: 'POINTS_PROVIDER',
    desc: ['You can only play this card if there are more complete rounds left to play than you have unused farmyard spaces.'],
    cost: { stone: 1 },
    vp: 2,
    prerequisite: 'see below',
  },
  impl: cardImpl,
})

export const D037_Sculpture_impl = D037_Sculpture.impl
