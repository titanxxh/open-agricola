import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { getExtraRoomCapacity } from '../card-effects'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { hasInactiveWorkerInSupply, familySize } from '../../domain/player'
import { reserveSupplyWorker, releaseSupplyWorker } from '../../domain/supply-workers'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'F092_FamilyPlanner'

const reserve = 'card_' + CARD_ID + '_reserve'
const settle = 'card_' + CARD_ID + '_settle'
const schedule = (p: PlayerState) => readCardExtraData<{ workerId: string; round: number }[]>(p, CARD_ID, 'schedule') ?? []
const hasRoom = (p: PlayerState) => p.rooms + getExtraRoomCapacity(p) > familySize(p)

registerAdHocAction({
  id: reserve,
  nameKey: 'actions.place-farmer.name',
  descriptionKey: 'actions.place-farmer.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_, p) => hasInactiveWorkerInSupply(p),
  execute: ({ player, params }) => {
    const round = Number(params?.round)
    const worker = reserveSupplyWorker(player, CARD_ID)
    if (!worker) return { type: 'fail', errorKey: 'log.familyFull' }
    writeCardExtraData(player, CARD_ID, 'schedule', [...schedule(player), { round, workerId: worker.id }])
    return { type: 'ok' }
  },
})

registerAdHocAction({
  id: settle,
  nameKey: 'actions.family-growth.name',
  descriptionKey: 'actions.family-growth.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ player, state, eventSink, params }) => {
    const due = schedule(player).find(e => e.round === state.round)
    const worker = player.workers.find(w => w.id === due?.workerId && w.supplyUse?.sourceCard === CARD_ID)
    if (!worker) return { type: 'fail', errorKey: 'log.familyFull' }
    writeCardExtraData(player, CARD_ID, 'schedule', schedule(player).filter(e => e.round !== state.round))
    if (params?.join && hasRoom(player)) {
      delete worker.supplyUse
      worker.isActive = true
      worker.isNewborn = false
      eventSink?.emit<'worker.placed'>({ type: 'worker.placed', workerId: worker.id, spaceId: 'home', viaCardId: CARD_ID })
    } else releaseSupplyWorker(state, player, worker)
    return { type: 'ok' }
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => {
      if (!hasInactiveWorkerInSupply(p)) return
      const children = [4, 7, 10].map(n => s.round + n).filter(round => round <= 14).map(round => ({
        type: 'leaf' as const, sourceCard: CARD_ID, optional: true, actionId: reserve, params: { round },
        choiceLabelKey: 'ui.round', choiceLabelParams: { round },
      }))
      if (children.length) return children.length === 1 ? children[0] : { type: 'seq', children }
    },
    onRoundStart: (s, p) => {
      if (!schedule(p).some(e => e.round === s.round)) return
      const back = { type: 'leaf' as const, actionId: settle, sourceCard: CARD_ID, choiceLabelKey: 'ui.interactionDecline' }
      if (!hasRoom(p)) return back
      return { type: 'xor', children: [
        { ...back, params: { join: true }, choiceLabelKey: 'actions.family-growth.name' }, back,
      ] }
    },
    getStatePresentation: p => ({ counters: { reserved: schedule(p).length } }),
  },
} satisfies CardImpl

export const F092_FamilyPlanner = defineOccupationCard({
  meta: {
    id: "F092_FamilyPlanner",
    name: "Family Planner",
    deck: "F",
    number: 92,
    category: "ACTIONS_BOOSTER",
    desc: ["Place up to 1 Person from your supply 4, 7, and 10 Round spaces from now. At the start of these Rounds, not earlier, you can move that Person into an empty Room or return it."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F092_FamilyPlanner_impl = F092_FamilyPlanner.impl
