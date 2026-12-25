import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { getExtraRoomCapacity } from '../card-effects'
import { familySize, hasInactiveWorkerInSupply } from '../../domain/player'
import { reserveSupplyWorker } from '../../domain/supply-workers'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'H010_CheerfulAnticipation'

const JOIN_ACTION_ID = 'card_' + CARD_ID + '_join'

const expected = (player: PlayerState) =>
  player.workers.find(worker => worker.supplyUse?.sourceCard === CARD_ID && worker.supplyUse.status === 'reserved')
const canJoin = (player: PlayerState) =>
  !!expected(player) && player.rooms + getExtraRoomCapacity(player) > familySize(player)

registerAdHocAction({
  id: JOIN_ACTION_ID,
  nameKey: 'actions.family-growth.name',
  descriptionKey: 'actions.family-growth.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_, player) => canJoin(player),
  execute: ({ player, eventSink }) => {
    const worker = expected(player)
    if (!worker || !canJoin(player)) return { type: 'fail', errorKey: 'log.familyFull' }
    delete worker.supplyUse
    worker.isActive = true
    worker.isNewborn = true
    eventSink?.emit<'worker.placed'>({ type: 'worker.placed', workerId: worker.id, spaceId: 'home', viaCardId: CARD_ID })
    return { type: 'ok' }
  },
})

const cardImpl = {
  prerequisiteCheck: hasInactiveWorkerInSupply,
  effect: {
    id: CARD_ID,
    onBuy: (_, player) => { reserveSupplyWorker(player, CARD_ID) },
    onStartHarvest: (_, player) => canJoin(player) ? { type: 'leaf', actionId: JOIN_ACTION_ID, sourceCard: CARD_ID } : undefined,
    getStatePresentation: player => ({ heldWorkerId: expected(player)?.id }),
  },
} satisfies CardImpl

export const H010_CheerfulAnticipation = defineMinorCard({
  meta: {
    id: "H010_CheerfulAnticipation",
    name: "Cheerful Anticipation",
    deck: "H",
    number: 10,
    category: "FARM_PLANNER",
    desc: ["Place a Person from your supply on this card (irretrievably for now). If you have room in your House at the start of a Harvest, move it to your House as a Newborn."],
    cost: {},
    implemented: true,
  },
  impl: cardImpl,
})
