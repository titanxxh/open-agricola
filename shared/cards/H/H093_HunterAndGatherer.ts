import { computeAllowedPlacementSpaces } from '../../actions/helpers/placement-availability'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isAccumulationSpace } from '../helpers/action-space-categories'
import { isCardFlagged } from '../helpers/card-state'
import { supplyWorkerTurnFlow, consumeSupplyWorkerTurn } from '../helpers/supply-worker-flow'
import { activeWorkers, hasInactiveWorkerInSupply } from '../../domain/player'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H093_HunterAndGatherer'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: () => ({ type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: false } }),
    contributeExtraTurn: (s, p, ctx) => {
      if (isCardFlagged(p, CARD_ID) || !p.resources.food || !hasInactiveWorkerInSupply(p)) return
      const workers = activeWorkers(p)
      if (!workers.length || !workers.every(w => s.actionSpaces.some(a => isAccumulationSpace(a) &&
        a.takenBy.some(ref => ref.playerId === p.id && ref.workerId === w.id && !ref.synthetic)))) return
      if (!evaluateWithReservedResources(s, p, { food: 1 }, (state, player) =>
        computeAllowedPlacementSpaces(state, player, { ignoreWorkerAvailability: true, actionHooks: ctx?.actionHooks }).length > 0)) return
      return supplyWorkerTurnFlow(s, p, CARD_ID, [
        payLeaf({ cardId: CARD_ID, cost: { food: 1 } }), consumeSupplyWorkerTurn(CARD_ID),
      ])
    },
  },
} satisfies CardImpl

export const H093_HunterAndGatherer = defineOccupationCard({
  meta: {
    id: "H093_HunterAndGatherer",
    name: "Hunter and Gatherer",
    deck: "H",
    number: 93,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, when all of your People are on accumulation spaces, on your next Turn, you can pay 1 <FOOD> to place a Person from your supply."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H093_HunterAndGatherer_impl = H093_HunterAndGatherer.impl
