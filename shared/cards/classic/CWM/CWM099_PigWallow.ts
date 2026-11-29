import {
  registerSelectionEffect,
  registerSelectionValidator,
} from '../../../actions/helpers/selection-effect-registry'
import type { ActionFlow, FarmTilePosition, GameState, PlayerState } from '../../../contract/types'
import { positionKey } from '../../../domain/farm'
import { getFarmyardTilePositions } from '../../../domain/farmyard-geometry'
import { playerBoard } from '../../../domain/player-board'
import { getOwnOrdinaryFenceBuildLimit, getOwnOrdinaryFenceReserveCount } from '../../../domain/supply-tokens'
import { collectLockedFarmTileKeys } from '../../card-effects'
import { defineMinorCard } from '../../card-source'
import {
  listReturnableEmptyFieldTiles,
  previewWithoutFieldTile,
  returnEmptyFieldTile,
} from '../../helpers/field-removal'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM099_PigWallow'
const SELECT = CARD_ID + '-return-field'

// A single new one-space pasture, fenced without Wood; normal fencing rules and the fence supply still apply.
const ONE_SPACE_POLICY = {
  segmentBounds: { total: { min: 1, max: 4 } },
  newPastureBounds: { count: { min: 1, max: 1 }, totalSize: { min: 1, max: 1 } },
  costPolicy: { fence: { wood: 0 } },
}
const ONE_SPACE_PASTURE_CONTEXT = { trueAction: false, fencePolicy: ONE_SPACE_POLICY }

const spaceEdges = ({ row, col }: FarmTilePosition) =>
  [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]

/** The card's own target: some farmyard space can become a new one-space pasture under the fence rules and supply. */
const canFenceOneSpace = (state: GameState, player: PlayerState): boolean => {
  const farmyard = playerBoard({ ...state, players: [player] }, 0).farmyard
  const existing = new Set(player.fenceSegments.map((segment) => segment.edge))
  const lockedKeys = collectLockedFarmTileKeys(player)
  const options = {
    ...ONE_SPACE_POLICY,
    skipPayment: true,
    ordinaryFenceBuildLimit: getOwnOrdinaryFenceBuildLimit(player),
    availableOrdinaryFenceTokens: getOwnOrdinaryFenceReserveCount(player),
  }
  return getFarmyardTilePositions(player).some((tile) => {
    const edges = spaceEdges(tile).filter((edge) => !existing.has(edge))
    return edges.length > 0 && farmyard.canBuildFence({ edges, freeFences: edges.length, options, lockedKeys }).ok
  })
}

/** Empty fields whose return still leaves a legal single-space pasture to fence. */
const returnableFields = (state: GameState, player: PlayerState) =>
  listReturnableEmptyFieldTiles(player).filter((tile) => canFenceOneSpace(state, previewWithoutFieldTile(player, tile)))

registerSelectionValidator(SELECT, ({ player, positions }) => {
  const allowed = new Set(listReturnableEmptyFieldTiles(player).map(positionKey))
  if (positions.length !== 1 || !allowed.has(positions[0]!)) return 'log.actionNotAvailable'
})

registerSelectionEffect(SELECT, ({ player, positions, eventSink, recordFarmOperation }): ActionFlow | void => {
  const [row, col] = positions[0]!.split('-').map(Number)
  const receipt = returnEmptyFieldTile(player, { row: row!, col: col! }, CARD_ID, eventSink)
  if (!receipt) return
  recordFarmOperation?.(receipt)
  return { type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, actionContext: ONE_SPACE_PASTURE_CONTEXT }
})

const cardImpl = {
  // Printed "1 empty Field", which must also leave a space to fence once returned (Admission).
  prerequisiteCheck: (player, state) => state !== undefined && returnableFields(state, player).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const selectableTiles = returnableFields(state, player)
      if (selectableTiles.length === 0) return
      return {
        type: 'leaf',
        actionId: 'selection',
        sourceCard: CARD_ID,
        actionContext: {
          selectionKind: 'farm-position',
          selectionEffect: SELECT,
          minSelections: 1,
          maxSelections: 1,
          selectableTiles,
        },
      }
    },
  },
} satisfies CardImpl

export const CWM099_PigWallow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Pig Wallow',
    deck: 'CWM',
    number: 99,
    desc: [
      'Immediately return 1 empty <FIELD> to the general supply to <FENCE> a single farmyard space (in the same or different space). (Normal <FENCE> rules still apply.) You do not need to pay <WOOD> for the <FENCE>. After you play this card, pass it to the player on your left, who adds it to his/her hand.',
    ],
    cost: {},
    vp: 0,
    prerequisite: '1 empty Field',
    passing: true,
    extraVp: false,
    implemented: true,
    artUrl: '/assets/classic/CWM/CWM099.png',
  },
  impl: cardImpl,
})

export const CWM099_PigWallow_impl = CWM099_PigWallow.impl
