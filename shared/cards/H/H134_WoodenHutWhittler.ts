import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H134_WoodenHutWhittler'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { wood: 1 }),
    computeBonusScore: (_state, player) => player.houseType === 'wood' ? player.rooms : 0,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H134_WoodenHutWhittler = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Wooden Hut Whittler",
    deck: "H",
    number: 134,
    category: "POINTS_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <WOOD>. During scoring, you get 1 <SCORE> for each Room in your Wooden House."],
    cost: {},
    extraVp: true,
    players: "3+",
  },
  impl: cardImpl,
})

export const H134_WoodenHutWhittler_impl = H134_WoodenHutWhittler.impl
