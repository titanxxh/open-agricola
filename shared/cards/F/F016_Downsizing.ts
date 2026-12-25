import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { canStartFencing, readFenceActionPolicy } from '../../actions/effects/fencing'
import { readFenceCostDiscounts } from '../../actions/helpers/fence-contributions'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import type { ActionFlow, FarmTilePosition } from '../../contract/types'
import { parsePositionKey, positionKey } from '../../domain/farm'
import { isCardFlagged } from '../helpers/card-state'
import { listReturnableBuiltRoomTiles, returnBuiltRoomTile } from '../helpers/room-removal'

const CARD_ID = 'F016_Downsizing'

const SELECT = CARD_ID + '-return-room'
const RETURN_ROOM = 'card_' + CARD_ID + '_return-room'

registerSelectionValidator(SELECT, ({ player, positions }) => {
  const allowed = listReturnableBuiltRoomTiles(player).map(positionKey)
  if (positions.length !== 1 || !allowed.includes(positions[0]!)) return 'log.actionNotAvailable'
})

registerSelectionEffect(SELECT, ({ state, player, positions, eventSink, recordFarmOperation }) => {
  const tile = parsePositionKey(positions[0]!)
  if (!tile) return
  const receipt = returnBuiltRoomTile(state, player, tile, CARD_ID, eventSink)
  if (receipt) recordFarmOperation?.(receipt)
})

registerAdHocAction({
  id: RETURN_ROOM,
  nameKey: 'actions.selection.name',
  descriptionKey: 'actions.selection.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, player, params, eventSink }) => {
    const tile = typeof params?.room === 'string' && parsePositionKey(params.room)
    const receipt = tile && returnBuiltRoomTile(state, player, tile, CARD_ID, eventSink)
    return receipt ? { type: 'ok', farmOperations: [receipt] } : { type: 'fail', errorKey: 'log.actionNotAvailable' }
  },
})

const returnRoom = (rooms: FarmTilePosition[]): ActionFlow => rooms.length === 1
  ? { type: 'leaf', actionId: RETURN_ROOM, sourceCard: CARD_ID, params: { room: positionKey(rooms[0]!) } }
  : {
      type: 'leaf', actionId: 'selection', sourceCard: CARD_ID,
      actionContext: {
        selectionKind: 'farm-position', selectionEffect: SELECT, minSelections: 1, maxSelections: 1, selectableTiles: rooms,
      },
    }

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-fences', cardIds: [CARD_ID], actions: ['fence'], phases: ['computeReplace'],
    handler: ctx => {
      const { state, player } = ctx
      const actionContext = JSON.parse(JSON.stringify(ctx.actionContext ?? {})) as Record<string, unknown>
      if (actionContext?.checkedReplaceAction || ctx.sourceCard === CARD_ID
        || isCardFlagged(player, CARD_ID) || player.houseType !== 'wood') return
      const policy = readFenceActionPolicy(actionContext)
      if (policy.allowedSegmentTypes && !policy.allowedSegmentTypes.includes('fence')) return
      const bounds = policy.segmentBounds
      const fenceContext = {
        ...actionContext,
        trueAction: ctx.trueAction,
        fenceCostDiscounts: [...readFenceCostDiscounts(actionContext), { sourceCard: CARD_ID, fenceCount: 7 }],
        fencePolicy: {
          ...policy,
          segmentBounds: { ...bounds, fence: { ...bounds?.fence, min: Math.max(1, bounds?.fence?.min ?? 0) } },
          cancelPolicy: 'forbidCancel',
        },
      }
      const rooms = listReturnableBuiltRoomTiles(player).filter(tile => {
        const roomTiles = player.roomTiles.filter(room => positionKey(room) !== positionKey(tile))
        const projected = { ...player, rooms: player.rooms - 1, roomTiles }
        const players = state.players.map(p => p.id === player.id ? projected : p)
        return canStartFencing(ctx.actionHooks, { ...state, players }, projected, undefined, fenceContext, {
          space: ctx.space, sourceCard: CARD_ID,
        })
      })
      if (!rooms.length) return
      return { sourceCard: CARD_ID, decline: true, alternativeFlow: {
        type: 'seq', children: [
          returnRoom(rooms),
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
          { type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, actionContext: fenceContext },
        ],
      } }
    },
  }],
} satisfies CardImpl

export const F016_Downsizing = defineMinorCard({
  meta: {
    id: "F016_Downsizing",
    name: "Downsizing",
    deck: "F",
    number: 16,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you build at least 1 <FENCE>, you can return 1 <WOOD> Room from your Farmyard board to your supply and build up to 7 <FENCE> at no cost."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const F016_Downsizing_impl = F016_Downsizing.impl
