import { defineMinorCard } from '../card-source'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import type { ActionFlow } from '../../contract/types'
import { parsePositionKey, positionKey } from '../../domain/farm'
import { listReturnableEmptyFieldTiles, returnEmptyFieldTile } from '../helpers/field-removal'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F005_AbandonedWillow'
const RETURN_FIELD = `${CARD_ID}-return-field`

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
  return gainLeaf(CARD_ID, { wood: 4 })
})

const cardImpl = {
  prerequisiteCheck: player => listReturnableEmptyFieldTiles(player).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      const selectableTiles = listReturnableEmptyFieldTiles(player)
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

export const F005_AbandonedWillow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Abandoned Willow",
    deck: "F",
    number: 5,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately return 1 empty <FIELD> to the general supply and get 4 <WOOD>."],
    cost: {},
    prerequisite: "1 empty Field",
    passing: true,
  },
  impl: cardImpl,
})

export const F005_AbandonedWillow_impl = F005_AbandonedWillow.impl
