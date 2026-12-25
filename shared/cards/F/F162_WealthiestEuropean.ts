import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { countOccupations } from '../helpers/prerequisites'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F162_WealthiestEuropean'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      if (countOccupations(player) !== 1 || state.round <= 1) return
      return {
        type: 'seq',
        children: Array.from({ length: state.round - 1 }, () => ({
          type: 'xor' as const,
          children: ['wood', 'clay', 'stone', 'reed'].map(key => gainLeaf(CARD_ID, { [key]: 1 })),
        })),
      }
    },
  },
} satisfies CardImpl

export const F162_WealthiestEuropean = defineOccupationCard({
  meta: {
    id: "F162_WealthiestEuropean",
    name: "Wealthiest European",
    deck: "F",
    number: 162,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["When you play this card, if this is your first Occupation, you immediately get 1 (same or different) Building Resource of your choice for each completed Round."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F162_WealthiestEuropean_impl = F162_WealthiestEuropean.impl
