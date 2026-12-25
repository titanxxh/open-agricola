import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { BASE_SOW_AMOUNT } from '../../domain/sow-amount'
import { getFarmyardTilePositions, positionKey } from '../../domain/farm'
import { addFarmyardSpaceState } from '../../domain/farm-operations'
import { getFarmyardSpaceStates, getPlacementBlockedFarmyardSpaceKeys } from '../../domain/farmyard-space-states'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'
import { reapCropSpaces } from '../helpers/reap-crop-spaces'
import { isSowExtraClosed, unconditionalSowExtra } from '../helpers/unconditional-sow-extra'

const CARD_ID = 'H118_LandscapeArchitect'
const planted = (player: PlayerState) => getFarmyardSpaceStates(player).filter(space => space.sourceCardId === CARD_ID && (space.crop?.remaining ?? 0) > 0).length
const unused = (player: PlayerState) => {
  const taken = new Set([...getUsedFarmyardTileKeys(player), ...getPlacementBlockedFarmyardSpaceKeys(player)])
  return getFarmyardTilePositions(player).filter(tile => !taken.has(positionKey(tile)))
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeSowableFields: player => isSowExtraClosed(player, CARD_ID) || planted(player) >= 3 ? []
      : unused(player).map(tile => ({ tile, allowedCrops: ['wood'], sourceCard: CARD_ID })),
    onSowExtraField: (player, tile, crop, amount) => {
      if (crop !== 'wood' || player.resources.wood < 1 || !unused(player).some(space => positionKey(space) === positionKey(tile))
        || planted(player) >= 3) return false
      player.resources.wood -= 1
      addFarmyardSpaceState(player, {
        spaceKey: positionKey(tile), sourceCardId: CARD_ID, kind: 'non-field-crop-space', blocksPlacement: true,
        crop: { kind: 'wood', remaining: amount ?? BASE_SOW_AMOUNT.wood },
      })
      return true
    },
    onHarvestFieldPhase: (state, player) => reapCropSpaces(state, player, CARD_ID),
  },
  listeners: unconditionalSowExtra(CARD_ID),
} satisfies CardImpl

export const H118_LandscapeArchitect = defineOccupationCard({
  meta: {
    id: "H118_LandscapeArchitect",
    name: "Landscape Architect",
    deck: "H",
    number: 118,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you take an unconditional __Sow__ action, you can plant <WOOD> on up to 3 unused Farmyard spaces as you would <GRAIN>. Spaces with planted <WOOD> are considered used."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
