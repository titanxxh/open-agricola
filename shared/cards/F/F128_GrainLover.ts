import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getHeldCropCount } from '../card-rule-contributions'
import { getFarmyardFields, getLogicalFields } from '../helpers/card-field'
import { getPermittedExtraSowableFields } from '../../domain/farmyard-interaction'

const CARD_ID = 'F128_GrainLover'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, p) => {
      if (state.round !== 7) return
      const excludedFields = [...getFarmyardFields(p).map(({ row, col }) => ({ row, col })), ...getPermittedExtraSowableFields(p).map(f => f.tile)]
      return { type: 'seq', optional: true, children: [
        { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext: { trueAction: false } },
        { type: 'leaf', actionId: 'sow', optional: true, sourceCard: CARD_ID, actionContext: {
          trueAction: false, cropType: 'grain', excludedFields, minSelections: 1, maxSelections: 1, autoResolveSingleSelection: true,
        } },
      ] }
    },
    computeSharedPostScore: state => {
      const counts = state.players.map(p => p.resources.grain + getHeldCropCount(p, 'grain') + getLogicalFields(p).reduce((sum, f) =>
        sum + f.stacks.reduce((n, stack) => n + (stack.kind === 'grain' ? stack.remaining : 0), 0), 0))
      const best = Math.max(...counts)
      return state.players.flatMap((p, i) => counts[i] === best ? [{ playerId: p.id, score: 2 }] : [])
    },
  },
} satisfies CardImpl

export const F128_GrainLover = defineOccupationCard({
  meta: {
    id: "F128_GrainLover",
    name: "Grain Lover",
    deck: "F",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["If there are 7 complete Rounds left to play, you can immediately plow 1 <FIELD> and sow <GRAIN> in it. During scoring, each player with the most <GRAIN> gets 2 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F128_GrainLover_impl = F128_GrainLover.impl
