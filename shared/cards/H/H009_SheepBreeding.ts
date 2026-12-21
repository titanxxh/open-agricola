import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H009_SheepBreeding'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { sheep: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H009_SheepBreeding = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Sheep Breeding",
    deck: "H",
    number: 9,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <SHEEP>."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    passing: true,
  },
  impl: cardImpl,
})

export const H009_SheepBreeding_impl = H009_SheepBreeding.impl
