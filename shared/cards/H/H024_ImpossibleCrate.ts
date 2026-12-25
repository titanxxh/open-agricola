import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { initCardState, writeCardExtraData, readCardExtraData, writeCardInfobox } from '../helpers/card-state'
import { canStartFencing } from '../../actions/effects/fencing'
import { getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'

const CARD_ID = 'H024_ImpossibleCrate'

const cardImpl = {
  prerequisiteCheck: p => getOwnOrdinaryFenceReserveCount(p) >= 12,
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => {
      const round = s.round + 3
      if (round > 14) return
      initCardState(p, CARD_ID).fences = 12
      writeCardExtraData(p, CARD_ID, 'targetRound', round)
      writeCardInfobox(p, CARD_ID, 'Round ' + round)
    },
    getRuleContributions: p => ({ reservedSupply: { fence: p.cardStates[CARD_ID]?.counters?.fences ?? 0 } }),
    onRoundStart: (s, p, ctx) => {
      if (readCardExtraData(p, CARD_ID, 'targetRound') !== s.round || !p.cardStates[CARD_ID]?.counters?.fences) return
      initCardState(p, CARD_ID).fences = 0
      writeCardInfobox(p, CARD_ID, '')
      const actionContext = { trueAction: true }
      if (!canStartFencing(ctx?.actionHooks, s, p, undefined, actionContext, { sourceCard: CARD_ID })) return
      return { type: 'leaf', sourceCard: CARD_ID, actionId: 'fence', actionContext }
    },
  },
} satisfies CardImpl

export const H024_ImpossibleCrate = defineMinorCard({
  meta: {
    id: "H024_ImpossibleCrate",
    name: "Impossible Crate",
    deck: "H",
    number: 24,
    category: "ACTIONS_BOOSTER",
    desc: ["Place 12 <FENCE> from your supply on the Round space 3 Rounds from now. Only at the start of that Round, you get them back and an immediate __Build Fences__ action."],
    cost: { wood: 2 },
    vp: 2,
    prerequisite: "12 Fences left in your supply",
    implemented: true,
  },
  presentation: { counters: ['fences'] },
  impl: cardImpl,
})

export const H024_ImpossibleCrate_impl = H024_ImpossibleCrate.impl
