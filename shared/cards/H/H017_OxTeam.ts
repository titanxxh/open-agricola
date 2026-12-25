import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H017_OxTeam'

const plow = (count: number): ActionFlow => {
  const leaf = { type: 'leaf' as const, sourceCard: CARD_ID, actionId: 'plow', actionContext: { trueAction: false } }
  if (count === 1) return { ...leaf, optional: true }
  return { type: 'seq', optional: true, children: [leaf, plow(count - 1)] }
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const count = Math.min(3, 14 - state.round)
      if (count > 0) return plow(count)
    },
  },
} satisfies CardImpl

export const H017_OxTeam = defineMinorCard({
  meta: {
    id: "H017_OxTeam",
    name: "Ox Team",
    deck: "H",
    number: 17,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow a number of <FIELD> equal to the number of complete Rounds left to play, to a maximum of 3 <FIELD>."],
    cost: { wood: 3 },
    vp: 1,
    prerequisite: "2 Cattle",
    implemented: true,
  },
  impl: cardImpl,
})

export const H017_OxTeam_impl = H017_OxTeam.impl
