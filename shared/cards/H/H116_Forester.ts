import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { BASE_SOW_AMOUNT } from '../../domain/sow-amount'
import { positionKey } from '../../domain/farm'
import { deriveVirtualTileCol } from '../helpers/card-field'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { registerNonFieldCropStore } from '../helpers/non-field-crops'
import { isSowExtraClosed, unconditionalSowExtra } from '../helpers/unconditional-sow-extra'

const CARD_ID = 'H116_Forester'
const places = [0, 1, 2, 3].map(slot => ({ row: -1, col: deriveVirtualTileCol(CARD_ID, slot) }))
const stacks = (player: PlayerState) => readCardExtraData<number[]>(player, CARD_ID, 'stacks') ?? []

registerNonFieldCropStore(CARD_ID, {
  read: player => stacks(player).map((remaining, slot) => ({ tile: places[slot]!, crop: 'wood', remaining })),
  takeOneFromEach: player => writeCardExtraData(player, CARD_ID, 'stacks', stacks(player).map(n => n - 1).filter(Boolean)),
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeSowableFields: player => isSowExtraClosed(player, CARD_ID) ? []
      : places.slice(stacks(player).length).map(tile => ({ tile, allowedCrops: ['wood'], sourceCard: CARD_ID })),
    onSowExtraField: (player, tile, crop, amount) => {
      if (crop !== 'wood' || player.resources.wood < 1 || stacks(player).length >= places.length || !places.some(place => positionKey(place) === positionKey(tile))) return false
      player.resources.wood -= 1
      writeCardExtraData(player, CARD_ID, 'stacks', [...stacks(player), amount ?? BASE_SOW_AMOUNT.wood])
      return true
    },
    getStatePresentation: player => ({ infobox: stacks(player).join(' + ') }),
  },
  listeners: unconditionalSowExtra(CARD_ID),
} satisfies CardImpl

export const H116_Forester = defineOccupationCard({
  meta: {
    id: "H116_Forester",
    name: "Forester",
    deck: "H",
    number: 116,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use an unconditional __Sow__ action, you can plant up to 4 stacks of <WOOD> on this card as you would <GRAIN>. This card is not considered a <FIELD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})
