import { BASE_SOW_AMOUNT } from '../../domain/sow-amount'
import { defineMinorCard } from '../card-source'
import { getPastureSize } from '../../domain/pasture'
import { positionKey } from '../../domain/farm'
import type { ExtraSowableField } from '../card-effects'
import { withCropsSownLikeVegetable } from '../card-rule-contributions'
import type { FarmTilePosition, PlayerState } from '../../contract/types'
import { plantCardFarmyardField, readCardFarmyardFields, registerCardFarmyardFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'B072_LoveforAgriculture'
registerCardFarmyardFields(CARD_ID)

type Pasture = PlayerState['pastures'][number]

const smallPastures = (player: PlayerState) =>
  player.pastures.filter((pasture) => getPastureSize(pasture) === 1 || getPastureSize(pasture) === 2)

const isSown = (player: PlayerState, pasture: Pasture) => {
  const planted = new Set(readCardFarmyardFields(player, CARD_ID).map(positionKey))
  return (pasture.tiles ?? []).some((tile) => planted.has(positionKey(tile)))
}

const anchorTile = (player: PlayerState, pasture: Pasture): FarmTilePosition | undefined => {
  const tiles = [...(pasture.tiles ?? [])].sort((a, b) => a.row - b.row || a.col - b.col)
  const stables = new Set(player.stableTiles.map(positionKey))
  return tiles.find((tile) => !stables.has(positionKey(tile))) ?? tiles[0]
}

const sowablePastures = (player: PlayerState) =>
  smallPastures(player).flatMap((pasture) => {
    if (isSown(player, pasture)) return []
    const tile = anchorTile(player, pasture)
    return tile ? [{ pasture, tile }] : []
  })

const cardImpl = {
  effect: {
    id: CARD_ID,

    onComputeSowableFields: (player): ExtraSowableField[] =>
      sowablePastures(player).map(({ tile }) => ({
        tile,
        allowedCrops: ['grain', 'vegetable'],
        sourceCard: CARD_ID,
        isField: true,
      })),

    onSowExtraField: (player, tile, crop, amount) => {
      if (!withCropsSownLikeVegetable(player, ['grain', 'vegetable']).includes(crop) || (player.resources[crop] ?? 0) <= 0) return false
      const target = sowablePastures(player).find((entry) => positionKey(entry.tile) === positionKey(tile))
      if (!target || !plantCardFarmyardField(player, CARD_ID, tile, crop, amount ?? BASE_SOW_AMOUNT[crop])) return false
      player.resources[crop] = (player.resources[crop] ?? 0) - 1
      return true
    },

    computePastureCapacityModifiers: (player) => {
      const sown = new Set(smallPastures(player).filter((pasture) => isSown(player, pasture)).map((pasture) => pasture.id))
      if (sown.size === 0) return []
      return [{
        sourceCard: CARD_ID,
        kind: 'additive',
        appliesTo: ({ pasture }) => sown.has(pasture.id),
        apply: (capacity, { pasture }) => Math.max(0, capacity - getPastureSize(pasture)),
      }]
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B072_LoveforAgriculture = defineMinorCard({
  presentation: { farmyardFields: true },
  meta: {
    id: CARD_ID,
    name: "Love for Agriculture",
    deck: "B",
    number: 72,
    category: "CROP_PROVIDER",
    desc: [
        "You can sow crops in pastures covering 1 or 2 farmyard spaces. If you do, these pastures are also considered <FIELD> and hold 1 and 2 animals less, respectively.",
      ],
    cost: {},
  },
  impl: cardImpl,
})

export const B072_LoveforAgriculture_impl = B072_LoveforAgriculture.impl
