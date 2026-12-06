import { defineMinorCard } from '../card-source'
import { addCardResourceGained } from '../helpers/card-state'
import { addResourcesFromCards } from '../../session/stats'
import { registerSelectionEffect } from '../../actions/helpers/selection-effect-registry'
import {
  listReturnableStableTiles,
  returnStableAtTile,
} from '../helpers/stable-removal'
import type { ActionFlow, FarmTilePosition } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'E076_LumberPile'
const FIELD_EFFECT = 'lumber-pile-return-stables'

registerSelectionEffect(FIELD_EFFECT, ({ player, positions, sourceCard }) => {
  let removed = 0
  for (const position of positions) {
    const [rowStr, colStr] = position.split('-')
    const row = Number(rowStr)
    const col = Number(colStr)
    if (!Number.isFinite(row) || !Number.isFinite(col)) continue
    const tile: FarmTilePosition = { row, col }
    if (returnStableAtTile(player, tile)) removed += 1
    if (removed >= 3) break
  }
  if (removed > 0) {
    const wood = removed * 3
    player.resources.wood = (player.resources.wood ?? 0) + wood
    if (sourceCard) {
      addCardResourceGained(player, sourceCard, { wood })
    }
    addResourcesFromCards(player, { wood })
  }
})

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: (_state, player) => {
    const selectableTiles = listReturnableStableTiles(player)
    if (selectableTiles.length === 0) return
    const flow: ActionFlow = {
      type: 'seq',
      optional: true,
      children: [
        {
          type: 'leaf',
          actionId: 'selection',
          sourceCard: CARD_ID,
          actionContext: {
            selectionKind: 'farm-position',
            selectionEffect: FIELD_EFFECT,
            maxSelections: Math.min(3, selectableTiles.length),
            selectableTiles,
          },
        },
      ],
    }
    return flow
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E076_LumberPile = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Lumber Pile',
    deck: 'E',
    number: 76,
    category: 'BUILDING_RESOURCES_-_WOOD_OR_CLAY',
    desc: [
        'When you play this card, you can immediately return up to 3 <STABLE> from your farmyard board to your supply and get 3 <WOOD> for each.',
      ],
  },
  impl: cardImpl,
})

export const E076_LumberPile_impl = E076_LumberPile.impl
