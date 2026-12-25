import { defineOccupationCard } from '../card-source'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H105_SceneryPainter'

export const H105_SceneryPainter = defineOccupationCard({
  meta: {
    id: "H105_SceneryPainter",
    name: "Scenery Painter",
    deck: "H",
    number: 105,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <WOOD>. As long as the 3 central Farmyard spaces in the middle row are all unused, at the start of each odd-numbered Round, you get 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      onBuy: () => gainLeaf(CARD_ID, { wood: 2 }),
      onRoundStart: (state, player) => {
        const used = getUsedFarmyardTileKeys(player)
        if (state.round % 2 && [1, 2, 3].every(col => !used.has('1-' + col))) return gainLeaf(CARD_ID, { food: 1 })
      },
    },
  },
})
