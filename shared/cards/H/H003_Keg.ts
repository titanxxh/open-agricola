import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { setCardFlag, writeCardExtraData } from '../helpers/card-state'
import { timedExtraTurnFlow } from '../timed-rule-obligations'
import type { TimedRule } from '../../contract/rule-plans'

const CARD_ID = 'H003_Keg'

const rules = [{
  retainAfterCardLeaves: true,
  key: 'current-round',
  at: { kind: 'supply-worker-round', fact: 'triggerRound', phase: 'contributeExtraTurn' },
  body: { kind: 'operation', operation: { kind: 'supply-worker-turn' } },
}] satisfies readonly TimedRule[]

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => {
      if (p.cardStates[CARD_ID]?.extraData?.triggerRound !== s.round) setCardFlag(p, CARD_ID, false)
      writeCardExtraData(p, CARD_ID, 'triggerRound', s.round)
    },
    timedRules: rules,
    extraTurnBeforeWorkers: true,
    contributeExtraTurn: (state, player) => timedExtraTurnFlow(state, player, CARD_ID, rules),
  },
} satisfies CardImpl

export const H003_Keg = defineMinorCard({
  meta: {
    id: "H003_Keg",
    name: "Keg",
    deck: "H",
    number: 3,
    category: "ACTIONS_BOOSTER",
    desc: ["Once this Round, you can place a Person from your supply."],
    cost: { wood: 1 },
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const H003_Keg_impl = H003_Keg.impl
