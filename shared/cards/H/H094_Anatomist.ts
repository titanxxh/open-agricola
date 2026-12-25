import { defineOccupationCard } from '../card-source'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { isCardFlagged } from '../helpers/card-state'
import { consumeSupplyWorkerTurn, supplyWorkerTurnFlow } from '../helpers/supply-worker-flow'
import type { CardImpl } from '../registry'

const CARD_ID = 'H094_Anatomist'

const cardImpl = {
  effect: {
    id: CARD_ID,
    extraTurnBeforeWorkers: true,
    onRoundStart: () => ({ type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: false } }),
    contributeExtraTurn: (state, player) => {
      if (![7, 10, 13].includes(state.round) || isCardFlagged(player, CARD_ID) || !hasInactiveWorkerInSupply(player)) return
      return supplyWorkerTurnFlow(state, player, CARD_ID, [consumeSupplyWorkerTurn(CARD_ID)])
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H094_Anatomist = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Anatomist",
    deck: "H",
    number: 94,
    category: "ACTIONS_BOOSTER",
    desc: ["In the Work Phases of Rounds 7, 10, and 13, you can place a Person from your supply."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H094_Anatomist_impl = H094_Anatomist.impl
