import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getLogicalFields } from '../helpers/card-field'

const CARD_ID = 'F028_EveningPrayer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => {
      const count = getLogicalFields(p).length
      if (!count) return
      const play = { type: 'leaf' as const, sourceCard: CARD_ID, actionId: 'occupation', params: { exactCost: { food: 1 } } }
      if (count === 1) return { ...play, optional: true }
      return { type: 'seq', optional: true, children: [play, { ...play, optional: true }] }
    },
  },
} satisfies CardImpl

export const F028_EveningPrayer = defineMinorCard({
  meta: {
    id: "F028_EveningPrayer",
    name: "Evening Prayer",
    deck: "F",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["If you have exactly 1 or at least 2 <FIELD>, you can immediately play 1 or 2 Occupations, respectively, for an Occupation cost of 1 <FOOD> per Occupation."],
    cost: {},
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: true,
  },
  impl: cardImpl,
})

export const F028_EveningPrayer_impl = F028_EveningPrayer.impl
