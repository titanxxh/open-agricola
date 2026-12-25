import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getActionNewlyEnclosedPastureTiles } from '../helpers/fence-events'
import { getPlowableTiles } from '../../actions/effects/plow'
import { getFarmyardFields } from '../helpers/card-field'

const CARD_ID = 'H019_DiskPlow'

const cardImpl = {
  prerequisiteCheck: p => getFarmyardFields(p).length > 0,
  listeners: [{
    id: CARD_ID + '-plow', cardIds: [CARD_ID], actionSpaces: ['fencing'], phases: ['after'],
    handler: ctx => {
      if (!getFarmyardFields(ctx.player).length) return
      const added = getActionNewlyEnclosedPastureTiles(ctx)
      const allowedTiles = getPlowableTiles(ctx.player).filter(tile =>
        added.some(pos => Math.abs(pos.row - tile.row) + Math.abs(pos.col - tile.col) === 1))
      if (!allowedTiles.length) return
      return {
        sourceCard: CARD_ID,
        flow: { type: 'leaf', sourceCard: CARD_ID, actionId: 'plow', optional: true, actionContext: { allowedTiles, trueAction: false } },
      }
    },
  }],
} satisfies CardImpl

export const H019_DiskPlow = defineMinorCard({
  meta: {
    id: "H019_DiskPlow",
    name: "Disk Plow",
    deck: "H",
    number: 19,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fencing__ action space, you can also plow 1 <FIELD>. This must be orthogonally adjacent to both a newly fenced Pasture space and an existing <FIELD>."],
    cost: { wood: 1 },
    prerequisite: "1 Field tile",
    implemented: true,
  },
  impl: cardImpl,
})

export const H019_DiskPlow_impl = H019_DiskPlow.impl
