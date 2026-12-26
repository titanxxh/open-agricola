import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { payGainFlow } from '../helpers/pay-gain-node'
import { hasInactiveWorkerInSupply } from '../../domain/player'
import { reserveSupplyWorker } from '../../domain/supply-workers'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'

const CARD_ID = 'F127_LadyInWaiting'

const JOIN = 'card_' + CARD_ID + '_join'
const waiting = (player: PlayerState) =>
  player.workers.find(worker => worker.supplyUse?.sourceCard === CARD_ID && worker.supplyUse.status === 'reserved')

registerAdHocAction({
  id: JOIN,
  nameKey: 'actions.family-growth.name',
  descriptionKey: 'actions.family-growth.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player) => waiting(player) !== undefined,
  execute: ({ player, eventSink }) => {
    const worker = waiting(player)
    if (!worker) return { type: 'fail', errorKey: 'log.familyFull' }
    delete worker.supplyUse
    worker.isActive = true
    worker.isNewborn = false
    eventSink?.emit<'worker.placed'>({ type: 'worker.placed', workerId: worker.id, spaceId: 'home', viaCardId: CARD_ID })
    return { type: 'ok' }
  },
})

const cardImpl = {
  prerequisiteCheck: (player, state) => !state || state.round > 4 || hasInactiveWorkerInSupply(player),
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => { if (state.round <= 4) reserveSupplyWorker(player, CARD_ID) },
    onRoundStart: (state, player) => state.round === 12 && waiting(player)
      ? payGainFlow({ cardId: CARD_ID, cost: { food: 2 }, followUp: [{ type: 'leaf', actionId: JOIN, sourceCard: CARD_ID }] })
      : undefined,
    getStatePresentation: player => ({ heldWorkerId: waiting(player)?.id }),
  },
} satisfies CardImpl

export const F127_LadyInWaiting = defineOccupationCard({
  meta: {
    id: "F127_LadyInWaiting",
    name: "Lady in Waiting",
    deck: "F",
    number: 127,
    category: "FARM_PLANNER",
    desc: ["If it is Stage 1, place 1 Person from your supply on this card. At the start of Round 12, you can move it, as an Adult, into your House for 2 <FOOD>, even without Room."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
