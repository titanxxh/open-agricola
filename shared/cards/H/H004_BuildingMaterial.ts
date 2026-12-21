import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H004_BuildingMaterial'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'xor' as const,
      children: [
        gainLeaf(CARD_ID, { wood: 1 }),
        gainLeaf(CARD_ID, { clay: 1 }),
      ],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H004_BuildingMaterial = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Building Material",
    deck: "H",
    number: 4,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get your choice of 1 <WOOD> or 1 <CLAY>."],
    cost: {},
    passing: true,
  },
  impl: cardImpl,
})

export const H004_BuildingMaterial_impl = H004_BuildingMaterial.impl
