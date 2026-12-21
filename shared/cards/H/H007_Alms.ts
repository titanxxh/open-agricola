import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H007_Alms'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state) => {
      const completed = state.round - 1
      if (completed <= 0) return
      return gainLeaf(CARD_ID, { food: completed })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H007_Alms = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Alms",
    deck: "H",
    number: 7,
    category: "FOOD_PROVIDER",
    desc: ["You immediately get 1 <FOOD> per completed Round."],
    cost: {},
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    passing: true,
  },
  impl: cardImpl,
})

export const H007_Alms_impl = H007_Alms.impl
