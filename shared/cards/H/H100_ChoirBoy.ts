import { defineOccupationCard } from '../card-source'
import { familySize } from '../../domain/player'
import type { CardImpl } from '../registry'

const CARD_ID = 'H100_ChoirBoy'

const GOODS = ['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable', 'fruit'] as const

const cardImpl = {
  prerequisiteCheck: player =>
    GOODS.reduce((sum, good) => sum + (player.resources[good] ?? 0), 0) <= 3,
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => familySize(player),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H100_ChoirBoy = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Choir Boy",
    deck: "H",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["Play this Occupation in Round 11 or before when you have max. 3 total Building Resources and Crops in your supply. During scoring, you get 1 <SCORE> per Person you have."],
    cost: {},
    extraVp: true,
    players: "1+",
    maxRound: 11,
  },
  impl: cardImpl,
})

export const H100_ChoirBoy_impl = H100_ChoirBoy.impl
