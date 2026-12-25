import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { animalKeysForState } from '../../contract/animals'
import { computeAllowedPlacementSpaces } from '../../actions/helpers/placement-availability'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { consumeSupplyWorkerTurn, supplyWorkerTurnFlow } from '../helpers/supply-worker-flow'
import { payLeaf } from '../helpers/pay-gain-node'
import { isCardFlagged } from '../helpers/card-state'

const CARD_ID = 'F022_AnimalFarm'

const cardImpl = {
  prerequisiteCheck: (p, s) => !!s && animalKeysForState(s).filter(key => (p.resources[key] ?? 0) > 0).length >= 2,
  effect: {
    id: CARD_ID,
    onRoundStart: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-flag', flag: false } }),
    extraTurnBeforeWorkers: true,
    contributeExtraTurn: (state, player, ctx) => {
      if (!hasInactiveWorkerInSupply(player) || isCardFlagged(player, CARD_ID)) return
      const choices = animalKeysForState(state)
        .filter(key => evaluateWithReservedResources(state, player, { [key]: 1 }, (s, p) =>
          computeAllowedPlacementSpaces(s, p, { ignoreWorkerAvailability: true, actionHooks: ctx?.actionHooks }).length > 0))
        .map(key => payLeaf({ cardId: CARD_ID, cost: { [key]: 1 } }))
      if (choices.length) return supplyWorkerTurnFlow(state, player, CARD_ID, [
        choices.length === 1 ? choices[0]! : { type: 'xor', children: choices },
        consumeSupplyWorkerTurn(CARD_ID),
      ])
    },
  },
} satisfies CardImpl

export const F022_AnimalFarm = defineMinorCard({
  meta: {
    id: "F022_AnimalFarm",
    name: "Animal Farm",
    deck: "F",
    number: 22,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, you can return 1 of your Animals to the general supply to place a Person from your supply."],
    cost: { wood: 1 },
    prerequisite: "2 Animal types",
    implemented: true,
  },
  impl: cardImpl,
})

export const F022_AnimalFarm_impl = F022_AnimalFarm.impl
