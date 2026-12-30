import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G016_ImportedTimber'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'fence', optional: true }),
  },
  listeners: [{
    id: CARD_ID + '-discount', cardIds: [CARD_ID], phases: ['computeCosts'], actions: ['fence'], fenceCostVariesBy: 'nothing',
    handler: ({ sourceCard, state }) => {
      if (sourceCard !== CARD_ID || state.round < 2) return
      const costs = { wood: 1 - state.round }
      return { costs, costAttribution: [{ sourceCard: CARD_ID, costs }] }
    },
  }],
} satisfies CardImpl

export const G016_ImportedTimber = defineMinorCard({
  meta: {
    id: "G016_ImportedTimber",
    name: "Imported Timber",
    deck: "G",
    number: 16,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately take a __Build Fences__ action, paying 1 <WOOD> less for each completed Round of the game."],
    cost: { wood: 1 },
    prerequisite: "No Occupations",
    occupationPrerequisites: { max: 0 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G016_ImportedTimber_impl = G016_ImportedTimber.impl
