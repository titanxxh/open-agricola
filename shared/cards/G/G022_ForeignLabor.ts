import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { TimedRule } from '../../contract/rule-plans'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { reserveSupplyWorker } from '../../domain/supply-workers'
import { writeCardExtraData } from '../helpers/card-state'
import { timedExtraTurnFlow } from '../timed-rule-obligations'

const CARD_ID = 'G022_ForeignLabor'
const RESERVE = 'card_G022_ForeignLabor_reserve'
const SLOTS = [0, 1, 2]

registerAdHocAction({
  id: RESERVE,
  nameKey: 'actions.place-farmer.name',
  descriptionKey: 'actions.place-farmer.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => hasInactiveWorkerInSupply(player),
  execute: ({ player, params }) => {
    const worker = reserveSupplyWorker(player, CARD_ID)
    if (!worker) return { type: 'fail', errorKey: 'log.familyFull' }
    writeCardExtraData(player, CARD_ID, `round${params?.slot}`, params?.round)
    writeCardExtraData(player, CARD_ID, `worker${params?.slot}`, worker.id)
    return { type: 'ok' }
  },
})

const rules = SLOTS.flatMap((slot): TimedRule[] => [
  {
    retainAfterCardLeaves: true, key: `release-${slot}`, at: { kind: 'card-round', fact: `round${slot}`, phase: 'onRoundStart' },
    consume: { clearCardFlag: true }, body: { kind: 'operation', operation: { kind: 'release-reserved-worker', workerFact: `worker${slot}` } },
  },
  {
    retainAfterCardLeaves: true, key: `turn-${slot}`, at: { kind: 'supply-worker-round', fact: `round${slot}`, phase: 'contributeExtraTurn' },
    body: { kind: 'operation', operation: { kind: 'supply-worker-turn' } },
  },
])

const cardImpl = {
  prerequisiteCheck: player => player.houseType === 'stone',
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      if (!hasInactiveWorkerInSupply(player)) return
      const first = state.round + 2 - state.round % 2
      const children = SLOTS.map(slot => ({ slot, round: first + 2 * slot })).filter(({ round }) => round <= 14).map(params => ({
        type: 'leaf' as const, actionId: RESERVE, sourceCard: CARD_ID, optional: true, params,
        choiceLabelKey: 'ui.round', choiceLabelParams: { round: params.round },
      }))
      if (children.length) return children.length === 1 ? children[0] : { type: 'seq', children }
    },
    timedRules: rules,
    extraTurnBeforeWorkers: true,
    contributeExtraTurn: (state, player) => timedExtraTurnFlow(state, player, CARD_ID, rules),
  },
} satisfies CardImpl

export const G022_ForeignLabor = defineMinorCard({
  meta: {
    id: "G022_ForeignLabor",
    name: "Foreign Labor",
    deck: "G",
    number: 22,
    category: "ACTIONS_BOOSTER",
    desc: ["Place up to 1 Person from your supply on each of the next 3 even-numbered Round spaces. In these Rounds, you can place the Person."],
    cost: { food: 2 },
    prerequisite: "Stone House",
    implemented: true,
  },
  impl: cardImpl,
})
