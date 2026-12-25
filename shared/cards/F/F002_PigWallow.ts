import { defineMinorCard } from '../card-source'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { parsePositionKey, positionKey } from '../../domain/farm'
import { listReturnableEmptyFieldTiles, previewWithoutFieldTile, returnEmptyFieldTile } from '../helpers/field-removal'
import { ONE_SPACE_FREE_FENCE_POLICY, canFenceOneNewSpace } from '../helpers/one-space-fence'
import type { CardImpl } from '../registry'

const CARD_ID = 'F002_PigWallow'
const RETURN_FIELD = `${CARD_ID}-return-field`

const returnableFields = (state: GameState, player: PlayerState) =>
  listReturnableEmptyFieldTiles(player).filter(tile => canFenceOneNewSpace(state, previewWithoutFieldTile(player, tile)))

registerSelectionValidator(RETURN_FIELD, ({ player, positions }) => {
  const allowed = new Set(listReturnableEmptyFieldTiles(player).map(positionKey))
  if (positions.length !== 1 || !allowed.has(positions[0]!)) return 'log.actionNotAvailable'
})
registerSelectionEffect(RETURN_FIELD, ({ player, positions, eventSink, recordFarmOperation }): ActionFlow | void => {
  const tile = parsePositionKey(positions[0]!)
  if (!tile) return
  const receipt = returnEmptyFieldTile(player, tile, CARD_ID, eventSink)
  if (!receipt) return
  recordFarmOperation?.(receipt)
  return {
    type: 'leaf',
    actionId: 'fence',
    sourceCard: CARD_ID,
    actionContext: { trueAction: false, fencePolicy: ONE_SPACE_FREE_FENCE_POLICY },
  }
})

const cardImpl = {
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
          selectionEffect: RETURN_FIELD,
          minSelections: 1,
          maxSelections: 1,
          selectableTiles,
        },
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F002_PigWallow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Pig Wallow",
    deck: "F",
    number: 2,
    category: "FARM_PLANNER",
    desc: ["Immediately return 1 empty <FIELD> to the general supply and, afterward, <FENCE> 1 Farmyard space without paying <WOOD> for the <FENCE>."],
    cost: {},
    prerequisite: "1 empty Field",
    passing: true,
  },
  impl: cardImpl,
})

export const F002_PigWallow_impl = F002_PigWallow.impl
