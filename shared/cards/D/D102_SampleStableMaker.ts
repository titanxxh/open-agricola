import { defineOccupationCard } from '../card-source'
import { addCardResourceGained } from '../helpers/card-state'
import { addResourcesFromCards } from '../../session/stats'
import { registerSelectionEffect } from '../../actions/helpers/selection-effect-registry'
import {
  listReturnableStableTiles,
  returnStableAtTile,
} from '../helpers/stable-removal'
import type { ActionFlow, FarmTilePosition } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'D102_SampleStableMaker'
const FIELD_EFFECT = 'sample-stable-maker-return'

registerSelectionEffect(FIELD_EFFECT, ({ player, positions, sourceCard }) => {
  if (positions.length === 0) return
  const [rowStr, colStr] = positions[0]!.split('-')
  const row = Number(rowStr)
  const col = Number(colStr)
  if (!Number.isFinite(row) || !Number.isFinite(col)) return
  const tile: FarmTilePosition = { row, col }
  const kind = returnStableAtTile(player, tile)
  if (!kind) return

  const gain = { wood: 1, grain: 1, food: 1 } as const
  player.resources.wood = (player.resources.wood ?? 0) + gain.wood
  player.resources.grain = (player.resources.grain ?? 0) + gain.grain
  player.resources.food = (player.resources.food ?? 0) + gain.food
  if (sourceCard) {
    addCardResourceGained(player, sourceCard, gain)
  }
  addResourcesFromCards(player, gain)
})

const cardImpl = {
  effect: {
  id: CARD_ID,
  onStartReturnHome: (_state, player) => {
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
            maxSelections: 1,
            selectableTiles,
          },
        },
        {
          type: 'leaf',
          actionId: 'improvement',
          sourceCard: CARD_ID,
          optional: true,
          actionContext: { types: ['minor'] },
        },
      ],
    }
    return flow
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D102_SampleStableMaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Sample Stable Maker',
    deck: 'D',
    number: 102,
    category: 'GOODS_PROVIDER',
    desc: [
        'At the start of each returning home phase, you can return a built <STABLE> to your supply to get 1 <WOOD>, 1 <GRAIN>, 1 <FOOD>, and a __Minor Improvement__ action.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const D102_SampleStableMaker_impl = D102_SampleStableMaker.impl
