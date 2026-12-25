import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { improvementAction } from '../../actions/effects/improvement'
import { isCardFlagged, setCardFlag } from '../helpers/card-state'

const CARD_ID = 'G131_Speculator'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => { setCardFlag(p, CARD_ID, s.round <= 4) },
    onRoundStart: (s, p, ctx) => {
      if (s.round !== 9 || !isCardFlagged(p, CARD_ID)) return
      const params = { types: ['major'], exactCost: {}, trueAction: false }
      if (!improvementAction.canBeExecutedByPlayer(s, p, { sourceCard: CARD_ID, actionHooks: ctx?.actionHooks, params })) return
      return { type: 'leaf', actionId: 'improvement', sourceCard: CARD_ID, params, optional: true }
    },
  },
} satisfies CardImpl

export const G131_Speculator = defineOccupationCard({
  meta: {
    id: "G131_Speculator",
    name: "Speculator",
    deck: "G",
    number: 131,
    category: "ACTIONS_BOOSTER",
    desc: ["If you play this card in Stage 1, at the start of Round 9, you can build a Major Improvement at no cost."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G131_Speculator_impl = G131_Speculator.impl
