import { defineMinorCard } from '../card-source'
import { getFarmyardTilePositions, positionKey } from '../../domain/farm'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'

const CARD_ID = 'H033_FrontGarden'

export const H033_FrontGarden = defineMinorCard({
  meta: {
    id: "H033_FrontGarden",
    name: "Front Garden",
    deck: "H",
    number: 33,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each unused Farmyard space surrounding your House, including diagonally. (You still get the negative <SCORE> for those unused spaces.)"],
    cost: { stone: 1 },
    extraVp: true,
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      computeBonusScore: (_s, player) => {
        const used = getUsedFarmyardTileKeys(player)
        return getFarmyardTilePositions(player).filter(
          t =>
            !used.has(positionKey(t)) &&
            player.roomTiles.some(r => Math.max(Math.abs(t.col - r.col), Math.abs(t.row - r.row)) === 1),
        ).length
      },
    },
  },
})
