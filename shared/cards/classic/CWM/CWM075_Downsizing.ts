import { readFenceActionPolicy } from '../../../actions/effects/fencing'
import { registerAdHocAction } from '../../../actions/helpers/ad-hoc-action-registry'
import {
  registerSelectionEffect,
  registerSelectionValidator,
} from '../../../actions/helpers/selection-effect-registry'
import type { ActionFlow, FarmTilePosition, PlayerState } from '../../../contract/types'
import { positionKey } from '../../../domain/farm'
import { defineMinorCard } from '../../card-source'
import { isCardFlagged } from '../../helpers/card-state'
import { listReturnableBuiltRoomTiles, returnBuiltRoomTile } from '../../helpers/room-removal'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM075_Downsizing'
const SELECT = CARD_ID + '-return-room'
const RETURN_ROOM = 'card_' + CARD_ID + '_return-room'
const FREE_FENCES = 7
const TRADE_CHOICE = 1

/** Once only, a Wooden room built this game can be traded for free fences. */
const canTradeRoom = (player: Readonly<PlayerState>): boolean =>
  !isCardFlagged(player as PlayerState, CARD_ID)
  && player.houseType === 'wood'
  && listReturnableBuiltRoomTiles(player).length > 0

const parseTile = (key: string): FarmTilePosition => {
  const [row, col] = key.split('-').map(Number)
  return { row: row!, col: col! }
}

registerSelectionValidator(SELECT, ({ player, positions }) => {
  const allowed = new Set(listReturnableBuiltRoomTiles(player).map(positionKey))
  if (positions.length !== 1 || !allowed.has(positions[0]!)) return 'log.actionNotAvailable'
})

registerSelectionEffect(SELECT, ({ state, player, positions, eventSink, recordFarmOperation }) => {
  const receipt = returnBuiltRoomTile(state, player, parseTile(positions[0]!), CARD_ID, eventSink)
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
    const key = typeof params?.room === 'string' ? params.room : ''
    const receipt = returnBuiltRoomTile(state, player, parseTile(key), CARD_ID, eventSink)
    return receipt ? { type: 'ok', farmOperations: [receipt] } : { type: 'fail', errorKey: 'log.actionNotAvailable' }
  },
})

const returnRoomFlow = (player: PlayerState): ActionFlow => {
  const rooms = listReturnableBuiltRoomTiles(player)
  const returnRoom: ActionFlow = rooms.length === 1
    ? { type: 'leaf', actionId: RETURN_ROOM, sourceCard: CARD_ID, params: { room: positionKey(rooms[0]!) } }
    : {
        type: 'leaf',
        actionId: 'selection',
        sourceCard: CARD_ID,
        actionContext: {
          selectionKind: 'farm-position',
          selectionEffect: SELECT,
          minSelections: 1,
          maxSelections: 1,
          selectableTiles: rooms,
        },
      }
  return {
    type: 'seq',
    children: [
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
      returnRoom,
    ],
  }
}

const cardImpl = {
  listeners: [
    {
      // "Build at least 1 fence" pays as usual; up to 7 additional fences become free for the room.
      id: CARD_ID + '-free-fences',
      cardIds: [CARD_ID],
      actions: ['fence'],
      phases: ['computeCosts'],
      monotoneFenceCost: true,
      handler: ({ player, params, actionContext }) => {
        if (!canTradeRoom(player)) return
        const edges = (params as { newFenceEdges?: unknown } | undefined)?.newFenceEdges
        const freeFences = Array.isArray(edges) ? Math.min(FREE_FENCES, edges.length - 1) : FREE_FENCES
        const woodPerFence = readFenceActionPolicy(actionContext).costPolicy?.fence?.wood ?? 1
        if (freeFences <= 0 || woodPerFence <= 0) return
        // Keeping the room is an explicit choice: a plain optional bonus would be pruned as the dearer payment.
        return {
          bonuses: [{
            choices: [{ discount: {} }, { discount: { wood: freeFences * woodPerFence } }],
            capDiscountAtCost: true,
            trackChoiceIndex: true,
            choiceAffectsState: true,
            sources: [CARD_ID],
          }],
        }
      },
    },
    {
      id: CARD_ID + '-return-room',
      cardIds: [CARD_ID],
      actions: ['pay'],
      phases: ['after'],
      mandatory: true,
      handler: ({ player, eventQuery }) => {
        if (!canTradeRoom(player)) return
        const traded = eventQuery.find('resource.paid', (event) => event.bonusChoiceIndex?.[CARD_ID] === TRADE_CHOICE)
        return traded ? { sourceCard: CARD_ID, flow: returnRoomFlow(player) } : undefined
      },
    },
  ],
} satisfies CardImpl

export const CWM075_Downsizing = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Downsizing',
    deck: 'CWM',
    number: 75,
    desc: [
      'Once during the game, when you build at least 1 <FENCE>, you may return 1 wooden room that you built this game and build up to 7 additional <FENCE> from your supply at no cost. If there was a person in that room, move them into the rest of your home.',
    ],
    cost: {},
    vp: 0,
    prerequisite: '1 Occupation',
    occupationPrerequisites: { min: 1 },
    passing: false,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM075.png',
  },
  impl: cardImpl,
})

export const CWM075_Downsizing_impl = CWM075_Downsizing.impl
