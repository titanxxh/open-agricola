import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getLogicalFields } from '../helpers/card-field'
import { positionKey } from '../../domain/farm'

const CARD_ID = 'F100_CloisterDweller'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_s, p) => {
      const fields = new Set(getLogicalFields(p).filter(f => f.kind === 'farmyard').map(positionKey))
      for (const pasture of p.pastures) {
        if (pasture.tiles.some(tile => fields.has(positionKey(tile)))) {
          for (const tile of pasture.tiles) fields.add(positionKey(tile))
        }
      }
      return [0, 1, 2, 3, 4].filter(col =>
        p.roomTiles.filter(tile => tile.col === col).length === 3 ||
        [0, 1, 2].every(row => fields.has(positionKey({ row, col }))) ||
        p.pastures.some(pasture => pasture.tiles.filter(tile => tile.col === col).length === 3)).length
    },
  },
} satisfies CardImpl

export const F100_CloisterDweller = defineOccupationCard({
  meta: {
    id: "F100_CloisterDweller",
    name: "Cloister Dweller",
    deck: "F",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each of the 5 columns of your Farmyard that is either all Rooms, all <FIELD>, or all in the same Pasture."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F100_CloisterDweller_impl = F100_CloisterDweller.impl
