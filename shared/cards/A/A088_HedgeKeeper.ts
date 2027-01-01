import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'A088_HedgeKeeper'

const FREE_FENCES = 3

const cardImpl = {
  effect: { id: CARD_ID, getRuleContributions: () => ({ freeFencesPerBuildAction: FREE_FENCES }) },
  listeners: [{
    id: 'A088-hedge-keeper-fencing-discount',
    cardIds: [CARD_ID],
    actions: ['fence'],
    phases: ['computeCosts'],
    fenceCostVariesBy: 'count',
    requiresTrueAction: true,
    handler: ({ params }) => {
      const edges = params?.newFenceEdges
      const free = Array.isArray(edges) ? Math.min(edges.length, FREE_FENCES) : 0
      if (!free) return
      return {
        trades: [{
          from: {},
          to: { wood: 1 },
          max: free,
          scope: 'action',
          source: CARD_ID,
          sourceId: CARD_ID,
        }],
      }
    },
  }],
} satisfies CardImpl

export const A088_HedgeKeeper = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Hedge Keeper",
    deck: "A",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["Each time you take a __Build Fences__ action, you do not have to pay <WOOD> for 3 of the <FENCE> you build."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const A088_HedgeKeeper_impl = A088_HedgeKeeper.impl
