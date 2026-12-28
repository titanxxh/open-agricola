import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H132_YeomanFarmer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    getRuleContributions: () => ({ negativeScoreCategories: ['empty', 'beggings'] }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H132_YeomanFarmer = defineOccupationCard({
  meta: {
    id: "H132_YeomanFarmer",
    name: "Yeoman Farmer",
    deck: "H",
    number: 132,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you only get negative <SCORE> for unused Farmyard spaces and Begging tokens."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H132_YeomanFarmer_impl = H132_YeomanFarmer.impl
