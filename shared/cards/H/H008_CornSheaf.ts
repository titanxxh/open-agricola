import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H008_CornSheaf'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { grain: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H008_CornSheaf = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Corn Sheaf",
    deck: "H",
    number: 8,
    category: "CROP_PROVIDER",
    desc: ["You immediately get 1 <GRAIN>."],
    cost: {},
    passing: true,
  },
  impl: cardImpl,
})

export const H008_CornSheaf_impl = H008_CornSheaf.impl
