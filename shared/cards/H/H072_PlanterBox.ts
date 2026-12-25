import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { positionKey } from '../../domain/farmyard-geometry'

const CARD_ID = 'H072_PlanterBox'

const cardImpl = {
  effect: {
    id: CARD_ID,
    modifySowAmount: ({ player, crop, target }) => {
      if (crop !== 'grain' && crop !== 'vegetable' || target.kind === 'card-field'
        || target.kind === 'extra' && !target.isField) return
      const pasture = player.pastures.find(({ tiles }) => tiles.some(tile => positionKey(tile) === positionKey(target)))
      const nearHouse = (pasture?.tiles ?? [target]).some(tile =>
        player.roomTiles.some(room => Math.abs(room.row - tile.row) + Math.abs(room.col - tile.col) === 1))
      if (nearHouse) return { delta: crop === 'grain' ? 2 : 1 }
    },
  },
} satisfies CardImpl

export const H072_PlanterBox = defineMinorCard({
  meta: {
    id: "H072_PlanterBox",
    name: "Planter Box",
    deck: "H",
    number: 72,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow, place an additional 1 <VEGETABLE>/2 <GRAIN> in each newly planted <VEGETABLE>/<GRAIN> <FIELD> that is orthogonally adjacent to your House."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
