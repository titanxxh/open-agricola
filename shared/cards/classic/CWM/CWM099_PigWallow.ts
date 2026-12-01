import {
  registerSelectionEffect,
  registerSelectionValidator,
} from '../../../actions/helpers/selection-effect-registry'
import type { ActionFlow, GameState, PlayerState } from '../../../contract/types'
import { positionKey } from '../../../domain/farm'
import { defineMinorCard } from '../../card-source'
import {
  listReturnableEmptyFieldTiles,
  previewWithoutFieldTile,
  returnEmptyFieldTile,
} from '../../helpers/field-removal'
import { ONE_SPACE_FREE_FENCE_POLICY, canFenceOneNewSpace } from '../../helpers/one-space-fence'
import type { CardImpl } from '../../registry'

const CARD_ID = 'CWM099_PigWallow'
const SELECT = CARD_ID + '-return-field'

const ONE_SPACE_PASTURE_CONTEXT = { trueAction: false, fencePolicy: ONE_SPACE_FREE_FENCE_POLICY }

/** Empty fields whose return still leaves a legal single-space pasture to fence. */
const returnableFields = (state: GameState, player: PlayerState) =>
  listReturnableEmptyFieldTiles(player).filter((tile) => canFenceOneNewSpace(state, previewWithoutFieldTile(player, tile)))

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
