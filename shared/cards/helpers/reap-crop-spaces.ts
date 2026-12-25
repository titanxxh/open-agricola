import type { FieldCrop } from '../../contract/field-crops'
import type { GameState, PlayerState } from '../../contract/types'
import { commitFarmOperation } from '../../domain/farm-operations'
import { getFarmyardSpaceStates } from '../../domain/farmyard-space-states'
import { gainLeaf } from './pay-gain-node'

export const recordHarvestedCrops = (game: GameState, player: PlayerState, harvested: Partial<Record<FieldCrop, number>>) => {
  const summary = game.harvestReapSummary?.[player.id]
  if (!summary) return
  for (const [key, amount] of Object.entries(harvested)) {
    const crop = key as FieldCrop
    summary.resources[crop] = (summary.resources[crop] ?? 0) + amount
  }
}

export const reapCropSpaces = (game: GameState, player: PlayerState, sourceCardId: string) => {
  const next = []
  const harvested: Partial<Record<FieldCrop, number>> = {}
  for (const state of getFarmyardSpaceStates(player)) {
    if (
      state.sourceCardId !== sourceCardId ||
      state.kind !== 'non-field-crop-space' ||
      !state.crop ||
      state.crop.remaining <= 0
    ) {
      next.push(state)
      continue
    }
    harvested[state.crop.kind] = (harvested[state.crop.kind] ?? 0) + 1
    const remaining = state.crop.remaining - 1
    if (remaining > 0) {
      next.push({ ...state, crop: { ...state.crop, remaining } })
    }
  }
  if (Object.keys(harvested).length === 0) return undefined
  commitFarmOperation(player, { kind: 'space-states', states: next, positions: [], sourceCardId })
  recordHarvestedCrops(game, player, harvested)
  return gainLeaf(sourceCardId, harvested)
}
