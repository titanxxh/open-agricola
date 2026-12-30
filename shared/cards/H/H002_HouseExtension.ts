import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { FarmTilePosition, PlayerState } from '../../contract/types'
import { parsePositionKey, positionKey } from '../../domain/farm'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import { buildRoomFarmInteraction } from '../../domain/farmyard-interaction'
import { getFarmyardFields } from '../helpers/card-field'
import { previewWithoutFieldTile, returnFieldTile } from '../helpers/field-removal'

const CARD_ID = 'H002_HouseExtension'
const EXCHANGE_FIELD = `${CARD_ID}-exchange-field`

const exchangeableFields = (player: PlayerState): FarmTilePosition[] => getFarmyardFields(player)
  .map(({ row, col }) => ({ row, col }))
  .filter(tile => buildRoomFarmInteraction(previewWithoutFieldTile(player, tile), 1, new Set([positionKey(tile)])).maxSelections > 0)

registerSelectionValidator(EXCHANGE_FIELD, ({ player, positions }) => {
  const allowed = exchangeableFields(player).map(positionKey)
  if (positions.length !== 1 || !allowed.includes(positions[0]!)) return 'log.actionNotAvailable'
})
registerSelectionEffect(EXCHANGE_FIELD, ({ state, player, positions, eventSink, recordFarmOperation }) => {
  const tile = parsePositionKey(positions[0]!)
  const receipt = tile && returnFieldTile(state, player, tile, CARD_ID, eventSink, { losesGoods: true })
  if (!receipt) return
  recordFarmOperation?.(receipt)
  return {
    type: 'leaf', actionId: 'construct', sourceCard: CARD_ID,
    actionContext: { maxRooms: 1, exactCost: {}, trueAction: false, allowedTiles: [tile], autoResolveSingleSelection: true },
  }
})

const cardImpl = {
  prerequisiteCheck: player => player.houseType === 'stone' && exchangeableFields(player).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_, player) => ({
      type: 'leaf', actionId: 'selection', sourceCard: CARD_ID,
      actionContext: { selectionKind: 'farm-position', selectionEffect: EXCHANGE_FIELD, minSelections: 1, maxSelections: 1, selectableTiles: exchangeableFields(player) },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H002_HouseExtension = defineMinorCard({
  meta: {
    id: "H002_HouseExtension",
    name: "House Extension",
    deck: "H",
    number: 2,
    category: "FARM_PLANNER",
    desc: ["Immediately exchange a <FIELD> that is adjacent to your House for a free <STONE> Room, losing the Goods in that <FIELD>, if any."],
    cost: { stone: 1 },
    prerequisite: "Stone House",
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})
