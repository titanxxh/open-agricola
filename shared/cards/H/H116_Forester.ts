import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { PlayerState } from '../../contract/types'
import { BASE_SOW_AMOUNT } from '../../domain/sow-amount'
import { positionKey } from '../../domain/farm'
import { deriveVirtualTileCol } from '../helpers/card-field'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import { recordHarvestedCrops } from '../helpers/reap-crop-spaces'
import { isSowExtraClosed, unconditionalSowExtra } from '../helpers/unconditional-sow-extra'

const CARD_ID = 'H116_Forester'
const places = [0, 1, 2, 3].map(slot => ({ row: -1, col: deriveVirtualTileCol(CARD_ID, slot) }))
const stacks = (player: PlayerState) => readCardExtraData<number[]>(player, CARD_ID, 'stacks') ?? []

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
    onHarvestFieldPhase: (state, player) => {
      const planted = stacks(player)
      if (!planted.length) return
      recordHarvestedCrops(state, player, { wood: planted.length })
      return { type: 'seq', children: [
        { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'stacks', value: planted.map(n => n - 1).filter(Boolean) } },
        gainLeaf(CARD_ID, { wood: planted.length }),
      ] }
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
