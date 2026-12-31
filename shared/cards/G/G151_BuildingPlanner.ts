import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { FutureMeepleRequest } from '../../contract/types'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { canStartFencingWithCardSupply } from '../helpers/fence-admission'
import { getAvailableStableSupplyCount, getOwnOrdinaryFenceReserveCount } from '../../domain/supply-tokens'
import { createEventQuery } from '../../events/query'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { constructUnitDiscountTrade } from '../helpers/construct-cost'

const CARD_ID = 'G151_BuildingPlanner'
const FENCES = 4
const FENCE_ROUND = 8
const fenceContext = {
  trueAction: false,
  fencePolicy: { allowedSegmentTypes: ['fence'], segmentBounds: { fence: { min: FENCES, max: FENCES } } },
}

type ScheduledItem = Extract<FutureMeepleRequest, { entries: unknown }>['entries'][number]

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const entries: ScheduledItem[] = []
      if (state.round < 6 && getAvailableStableSupplyCount(state, player) >= 1) {
        entries.push({ round: 6, resources: { stable: 1 }, actionContext: { exactCost: { wood: 1, max: 1 }, autoResolveSingleSelection: true } })
      }
      if (state.round < FENCE_ROUND && getOwnOrdinaryFenceReserveCount(player) >= FENCES) {
        entries.push({ round: FENCE_ROUND, resources: { fence: FENCES } })
        writeCardExtraData(player, CARD_ID, 'fences', FENCES)
      }
      if (state.round < 10) entries.push({ round: 10, roomType: 'wood' })
      return entries.length > 0 ? futureMeeplesNode({ cardId: CARD_ID, playerId: player.id, entries }) : undefined
    },
    getRuleContributions: player => ({ reservedSupply: { fence: readCardExtraData<number>(player, CARD_ID, 'fences') ?? 0 } }),
    onRoundStart: (state, player, ctx) => {
      if (state.round !== FENCE_ROUND || !readCardExtraData<number>(player, CARD_ID, 'fences')) return
      writeCardExtraData(player, CARD_ID, 'fences', 0)
      if (!canStartFencingWithCardSupply(ctx?.actionHooks, state, player, fenceContext, CARD_ID)) return
      return { type: 'seq', children: [{ type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, optional: true, actionContext: fenceContext }] }
    },
  },
  listeners: [{
    id: CARD_ID + '-fence-discount', cardIds: [CARD_ID], actions: ['fence'], phases: ['computeCosts'], fenceCostVariesBy: 'nothing',
    handler: ({ sourceCard }) => {
      if (sourceCard !== CARD_ID) return
      const costs = { wood: -1 }
      return { costs, costAttribution: [{ sourceCard: CARD_ID, costs }] }
    },
  }, {
    id: CARD_ID + '-room-discount', cardIds: [CARD_ID], actions: ['construct'], phases: ['computeCosts'],
    handler: ({ sourceCard }) => sourceCard === CARD_ID ? { trades: [constructUnitDiscountTrade(CARD_ID, { wood: 1 })] } : undefined,
  }, {
    id: CARD_ID + '-room', cardIds: [CARD_ID], actions: ['receive'], phases: ['after'],
    handler: ({ player, actionEvents }) => {
      const received = createEventQuery(actionEvents ?? []).has('futureMeeple.resolved', event =>
        event.cardId === CARD_ID && event.playerId === player.id && event.roomType === 'wood')
      if (!received || player.houseType !== 'wood') return
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'leaf', actionId: 'construct', sourceCard: CARD_ID, optional: true,
          actionContext: { maxRooms: 1, allowedRoomTypes: ['wood'], trueAction: false, autoResolveSingleSelection: true },
        },
      }
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G151_BuildingPlanner = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Building Planner",
    deck: "G",
    number: 151,
    category: "ACTIONS_BOOSTER",
    desc: ["Place 1 <STABLE>, 4 <FENCE>, and 1 <WOOD> Room on Round spaces 6, 8, and 10, respectively. At the start of these Rounds, you can build the respective Item paying 1 <WOOD> less."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G151_BuildingPlanner_impl = G151_BuildingPlanner.impl
