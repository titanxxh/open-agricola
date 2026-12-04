import { BASE_SOW_AMOUNT } from '../../domain/sow-amount'
import { defineMinorCard } from '../card-source'
import { getPastureSize } from '../../domain/pasture'
import { positionKey } from '../../domain/farm'
import type { ExtraSowableField } from '../card-effects'
import type { CardListenerRegistration } from '../card-listeners'
import type { FarmTilePosition, PlayerState } from '../../contract/types'
import { plantCardFarmyardField, readCardFarmyardFields, registerCardFarmyardFields } from '../helpers/card-field'
import { canSow } from '../../actions/effects/sow'
import type { CardImpl } from '../registry'

const CARD_ID = 'B072_LoveforAgriculture'
registerCardFarmyardFields(CARD_ID)

type Pasture = PlayerState['pastures'][number]

const smallPastures = (player: PlayerState) =>
  player.pastures.filter((pasture) => getPastureSize(pasture) === 1 || getPastureSize(pasture) === 2)

/** A sown pasture is a field until its last crop is harvested; the helper stores it at one of its spaces. */
const isSown = (player: PlayerState, pasture: Pasture) => {
  const planted = new Set(readCardFarmyardFields(player, CARD_ID).map(positionKey))
  return (pasture.tiles ?? []).some((tile) => planted.has(positionKey(tile)))
}

/** The crops sit on the first space without a stable. */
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

const isDoableListener: CardListenerRegistration = {
  id: 'B72-love-agriculture-isdoable-sow',
  cardIds: [CARD_ID],
  phases: ['isDoable'],
  actions: ['sow'],
  handler: ({ player }) => {
    if (canSow(player)) return
    if (player.resources.grain <= 0 && player.resources.vegetable <= 0) return
    if (sowablePastures(player).length === 0) return
    return { doable: true }
  },
}

const cardImpl = {
  listeners: [isDoableListener],
  effect: {
    id: CARD_ID,

    onComputeSowableFields: (player): ExtraSowableField[] =>
      sowablePastures(player).map(({ tile }) => ({
        tile,
        allowedCrops: ['grain', 'vegetable'],
        sourceCard: CARD_ID,
        // "these pastures are also considered fields"
        isField: true,
      })),

    onSowExtraField: (player, tile, crop, amount) => {
      if (crop !== 'grain' && crop !== 'vegetable' || player.resources[crop] <= 0) return false
      const target = sowablePastures(player).find((entry) => positionKey(entry.tile) === positionKey(tile))
      if (!target || !plantCardFarmyardField(player, CARD_ID, tile, crop, amount ?? BASE_SOW_AMOUNT[crop])) return false
      player.resources[crop] -= 1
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
