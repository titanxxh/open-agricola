import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { computeAllowedPlacementSpaces } from '../../actions/helpers/placement-availability'
import type { Resource } from '../../contract/types'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { reserveSupplyWorker } from '../../domain/supply-workers'
import type { CardEffect } from '../card-effects'
import { isCardFlagged, setCardFlag } from './card-state'
import { payGainFlow } from './pay-gain-node'
import { supplyWorkerTurnFlow } from './supply-worker-flow'

export const reservedWorkerTurn = (cardId: string, cost: Partial<Resource>) => {
  const reserve = 'card_' + cardId + '_reserve'
  registerAdHocAction({
    id: reserve,
    nameKey: 'actions.place-farmer.name',
    descriptionKey: 'actions.place-farmer.description',
    roundAvailable: 1,
    gainPerRound: {},
    canBeExecutedByPlayer: (_, p) => hasInactiveWorkerInSupply(p),
    execute: ({ state, player }) => {
      const worker = reserveSupplyWorker(player, cardId)
      if (!worker?.supplyUse) return { type: 'fail', errorKey: 'log.familyFull' }
      worker.supplyUse.returnRound = state.round
      setCardFlag(player, cardId, false)
      return { type: 'ok' }
    },
  })
  const effect: CardEffect = {
    id: cardId,
    extraTurnBeforeWorkers: true,
    contributeExtraTurn: (s, p, ctx) => {
      if (isCardFlagged(p, cardId)) return
      const worker = p.workers.find(w => w.supplyUse?.sourceCard === cardId
        && w.supplyUse.status === 'reserved' && w.supplyUse.returnRound === s.round)
      if (!worker || !computeAllowedPlacementSpaces(s, p, { ignoreWorkerAvailability: true, actionHooks: ctx?.actionHooks }).length) return
      return supplyWorkerTurnFlow(s, p, cardId, [], worker.id)
    },
  }
  return {
    effect,
    offer: () => payGainFlow({ cardId, cost, followUp: [{ type: 'leaf', actionId: reserve, sourceCard: cardId }] }),
  }
}
