import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getFarmyardTilePositions } from '../../domain/farm'
import { getFarmyardFields } from '../helpers/card-field'

const CARD_ID = 'H020_Plots'

const cardImpl = {
  prerequisiteCheck: p => getFarmyardFields(p).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: (_, p) => {
      const allowedTiles = getFarmyardTilePositions(p).filter(t =>
        p.roomTiles.some(room => Math.abs(t.row - room.row) + Math.abs(t.col - room.col) === 1))
      const leaf = { type: 'leaf' as const, sourceCard: CARD_ID, actionId: 'plow', actionContext: { trueAction: false, allowedTiles } }
      return { type: 'seq', optional: true, children: [leaf, { ...leaf, optional: true }] }
    },
  },
} satisfies CardImpl

export const H020_Plots = defineMinorCard({
  meta: {
    id: "H020_Plots",
    name: "Plots",
    deck: "H",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow up to 2 <FIELD>, one after another. These must be orthogonally adjacent to both your House and an existing <FIELD> tile."],
    cost: { wood: 1, vegetable: 1 },
    vp: 1,
    prerequisite: "1 Field tile",
    implemented: true,
  },
  impl: cardImpl,
})

export const H020_Plots_impl = H020_Plots.impl
