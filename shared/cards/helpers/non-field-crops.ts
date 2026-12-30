import type { FieldCrop } from '../../contract/field-crops'
import type { FarmTilePosition, PlayerState } from '../../contract/types'
import { commitFarmOperation } from '../../domain/farm-operations'
import { parsePositionKey } from '../../domain/farmyard-geometry'
import { getFarmyardSpaceStates } from '../../domain/farmyard-space-states'
import { hasGrowingFruitTrees } from '../../domain/fruit-trees'
import { getLogicalFields } from './card-field'

export type NonFieldCrop = Readonly<{ sourceCard: string; tile: FarmTilePosition; crop: FieldCrop; remaining: number }>

export type NonFieldCropStore = {
  read: (player: PlayerState) => readonly Omit<NonFieldCrop, 'sourceCard'>[]
  takeOneFromEach: (player: PlayerState) => void
}

const stores = new Map<string, NonFieldCropStore>()

export const registerNonFieldCropStore = (cardId: string, store: NonFieldCropStore) => {
  stores.set(cardId, store)
}

const playedStores = (player: PlayerState) =>
  [...stores].filter(([cardId]) => player.occupationPlayed.includes(cardId) || player.minorPlayed.includes(cardId))

const getSpaceCrops = (player: PlayerState): NonFieldCrop[] =>
  getFarmyardSpaceStates(player).flatMap(({ kind, crop, spaceKey, sourceCardId }) => {
    const tile = kind === 'non-field-crop-space' && crop && crop.remaining > 0 ? parsePositionKey(spaceKey) : null
    return tile ? [{ sourceCard: sourceCardId, tile, crop: crop!.kind, remaining: crop!.remaining }] : []
  })

export const getNonFieldCrops = (player: PlayerState): readonly NonFieldCrop[] => [
  ...getSpaceCrops(player),
  ...playedStores(player).flatMap(([sourceCard, store]) => store.read(player).map(crop => ({ sourceCard, ...crop }))),
]

export const hasFieldPhaseYield = (player: PlayerState): boolean =>
  getLogicalFields(player).some(field => field.stacks.length > 0) || getNonFieldCrops(player).length > 0
  || hasGrowingFruitTrees(player)

export const takeOneOfEachNonFieldCrop = (player: PlayerState): readonly NonFieldCrop[] => {
  const taken = getNonFieldCrops(player)
  if (getSpaceCrops(player).length > 0) {
    commitFarmOperation(player, {
      kind: 'space-states', positions: [],
      states: getFarmyardSpaceStates(player).flatMap(state => {
        if (state.kind !== 'non-field-crop-space' || !state.crop) return [state]
        const remaining = state.crop.remaining - 1
        return remaining > 0 ? [{ ...state, crop: { ...state.crop, remaining } }] : []
      }),
    })
  }
  for (const [, store] of playedStores(player)) store.takeOneFromEach(player)
  return taken
}
