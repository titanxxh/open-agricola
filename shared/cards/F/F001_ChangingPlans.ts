import { canAccommodateAllAnimals } from '../../domain/animal-zones'
import { validatePlowSelection } from '../../domain/farmyard'
import { collectLockedFarmTileKeys } from '../card-effects'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState, FarmTilePosition } from '../../contract/types'
import { registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'
import { getPlowableTiles } from '../../actions/effects/plow'
import { listReturnableStableTiles, returnStableAtTile } from '../helpers/stable-removal'
import { parsePositionKey } from '../../domain/farm'

const CARD_ID = 'F001_ChangingPlans'

const selection = CARD_ID + '-return'
const canPlowAgain = (player: PlayerState, tile: FarmTilePosition) => {
  const result = validatePlowSelection(player, tile, collectLockedFarmTileKeys(player))
  return result.ok && getPlowableTiles(result.player).length > 0
}
const canFollow = (p: PlayerState, positions: FarmTilePosition[]) => {
  const preview = structuredClone(p)
  if (!positions.every(tile => returnStableAtTile(preview, tile))) return false
  return getPlowableTiles(preview).some(tile => positions.length === 1 ||
    canPlowAgain(preview, tile))
}

const choices = (p: PlayerState) => {
  const tiles = listReturnableStableTiles(p)
  const pairs = tiles.flatMap((a, i) => tiles.slice(i + 1).filter(b => canFollow(p, [a, b])).map(b => [a, b]))
  const selectableTiles = tiles.filter(tile => pairs.some(pair => pair.includes(tile)) || canFollow(p, [tile]))
  return { selectableTiles, maxSelections: pairs.length ? 2 : 1 }
}

registerSelectionValidator(selection, ({ player, positions }) => {
  const tiles = positions.map(parsePositionKey).filter((tile): tile is FarmTilePosition => !!tile)
  if (tiles.length !== positions.length || !canFollow(player, tiles)) return 'log.plowFail'
})

registerSelectionEffect(selection, ({ state, player, positions }) => {
  for (const key of positions) returnStableAtTile(player, parsePositionKey(key)!)
  const first = getPlowableTiles(player).filter(tile => positions.length === 1 ||
    canPlowAgain(player, tile))
  return {
    type: 'seq', children: [
      ...(canAccommodateAllAnimals(state, player, []) ? [] : [{ type: 'leaf' as const, actionId: 'reorganize', sourceCard: CARD_ID }]),
      ...positions.map((_, i) => ({
        type: 'leaf' as const, actionId: 'plow', sourceCard: CARD_ID, actionContext: { trueAction: false, ...(i === 0 ? { allowedTiles: first } : {}) },
      })),
    ],
  }
})

const cardImpl = {
  prerequisiteCheck: p => choices(p).selectableTiles.length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => ({
      type: 'leaf', sourceCard: CARD_ID, actionId: 'selection',
      actionContext: { selectionKind: 'farm-position', selectionEffect: selection, minSelections: 1, ...choices(p) },
    }),
  },
} satisfies CardImpl

export const F001_ChangingPlans = defineMinorCard({
  meta: {
    id: "F001_ChangingPlans",
    name: "Changing Plans",
    deck: "F",
    number: 1,
    category: "FARM_PLANNER",
    desc: ["Immediately return 1 or 2 <STABLE> from your Farmyard board to your supply and, afterward, plow 1 or 2 <FIELD>, respectively."],
    cost: {},
    prerequisite: "1 Stable",
    passing: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const F001_ChangingPlans_impl = F001_ChangingPlans.impl
