import type { ActionFlow, FarmTilePosition, FarmyardSpaceState, PlayerState } from '../../contract/types'
import { positionKey } from '../../domain/farm'
import { addFarmyardSpaceState } from '../../domain/farm-operations'
import { getUsableFarmyardTilePositions } from '../../domain/farmyard-usage'
import { registerSelectionCandidates, registerSelectionEffect, registerSelectionValidator } from '../../actions/helpers/selection-effect-registry'

export function farmTokenSelection(
  cardId: string,
  token: Pick<FarmyardSpaceState, 'resources' | 'pastureBorder'>,
  options: { adjacentHouse?: boolean } = {},
) {
  const effect = cardId + '-farm-token'
  const placedOn = (spaceKey: string): FarmyardSpaceState => ({
    ...token,
    spaceKey,
    sourceCardId: cardId,
    kind: 'blocked-farmyard-space',
    blocksPlacement: true,
  })
  registerSelectionEffect(effect, ({ player, positions, eventSink, recordFarmOperation }) => {
    for (const key of positions) recordFarmOperation?.(addFarmyardSpaceState(player, placedOn(key), eventSink))
  })
  const candidates = (player: PlayerState): FarmTilePosition[] =>
    getUsableFarmyardTilePositions(player).filter(
      (tile) =>
        !options.adjacentHouse ||
        player.roomTiles.some(
          (room) => Math.abs(room.row - tile.row) + Math.abs(room.col - tile.col) === 1,
        ),
    )
  registerSelectionCandidates(effect, candidates)
  registerSelectionValidator(effect, ({ player, positions }) => {
    const allowed = new Set(candidates(player).map(positionKey))
    if (positions.length !== 1 || !allowed.has(positions[0]!)) return 'log.actionNotAvailable'
  })
  return {
    candidates,
    flow: (player: PlayerState): ActionFlow => {
      const selectableTiles = candidates(player)
      const [onlyTile] = selectableTiles
      if (onlyTile && selectableTiles.length === 1) {
        return {
          type: 'leaf',
          actionId: 'special-effect',
          sourceCard: cardId,
          params: { kind: 'add-farmyard-space-state', state: placedOn(positionKey(onlyTile)) },
        }
      }
      return {
        type: 'leaf',
        actionId: 'selection',
        sourceCard: cardId,
        actionContext: {
          selectionKind: 'farm-position',
          selectionEffect: effect,
          minSelections: 1,
          maxSelections: 1,
          selectableTiles,
        },
      }
    },
  }
}
