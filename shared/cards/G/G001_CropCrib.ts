import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { FarmTilePosition, PlayerState } from '../../contract/types'
import { parsePositionKey, positionKey } from '../../domain/farm'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import { getFarmyardFields, getLogicalFields } from '../helpers/card-field'
import { returnFieldTile } from '../helpers/field-removal'

const CARD_ID = 'G001_CropCrib'
const RETURN_FIELD = `${CARD_ID}-return-field`

const returnableFields = (player: PlayerState): FarmTilePosition[] => getFarmyardFields(player)
  .filter(({ stacks }) => stacks.length === 1 && stacks[0]!.kind === 'grain' && stacks[0]!.remaining === 3)
  .map(({ row, col }) => ({ row, col }))

registerSelectionValidator(RETURN_FIELD, ({ player, positions }) => {
  const allowed = returnableFields(player).map(positionKey)
  if (positions.length !== 1 || !allowed.includes(positions[0]!)) return 'log.actionNotAvailable'
})
registerSelectionEffect(RETURN_FIELD, ({ state, player, positions, eventSink, recordFarmOperation }) => {
  const tile = parsePositionKey(positions[0]!)
  const receipt = tile && returnFieldTile(state, player, tile, CARD_ID, eventSink)
  if (!receipt) return
  recordFarmOperation?.(receipt)
  return {
    type: 'leaf', actionId: 'construct', optional: true, sourceCard: CARD_ID,
    actionContext: { maxRooms: 1, exactCost: {}, trueAction: false },
  }
})

const cardImpl = {
  prerequisiteCheck: player => getLogicalFields(player).filter(field => field.stacks.length > 0).length >= 2,
  effect: {
    id: CARD_ID,
    onBuy: (_, player) => {
      const selectableTiles = returnableFields(player)
      if (selectableTiles.length) return {
        type: 'leaf', actionId: 'selection', sourceCard: CARD_ID,
        actionContext: { selectionKind: 'farm-position', selectionEffect: RETURN_FIELD, minSelections: 1, maxSelections: 1, selectableTiles },
      }
    },
  },
} satisfies CardImpl

export const G001_CropCrib = defineMinorCard({
  meta: {
    id: "G001_CropCrib",
    name: "Crop Crib",
    deck: "G",
    number: 1,
    category: "FARM_PLANNER",
    desc: ["Immediately return 1 planted <FIELD> with 3 sown <GRAIN> in it. If you do, you can build a Room at no additional cost."],
    cost: { grain: 1, wood: 1 },
    prerequisite: "2 planted Fields",
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})
