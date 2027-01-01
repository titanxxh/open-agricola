import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W124_WattleFence'

const cardImpl = {
  listeners: [{
    id: 'W124-wattle-fence-discount',
    cardIds: [CARD_ID],
    actions: ['fence'],
    phases: ['computeCosts'],
    fenceCostVariesBy: 'count',
    handler: ({ player, params }) => {
      const edges = params?.newFenceEdges
      const free = Array.isArray(edges) ? Math.min(edges.length, player.fruitTrees?.length ?? 0) : 0
      if (free === 0) return
      const costs = { wood: -free }
      return { costs, costAttribution: [{ sourceCard: CARD_ID, costs }] }
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W124_WattleFence = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Wattle Fence",
    deck: "W",
    number: 124,
    category: "FARM_PLANNER",
    desc: ["Each time you build <FENCE>, you can build a number of <FENCE> at no cost, up to the number of Fruit Trees in your Farmyard."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W124_WattleFence_impl = W124_WattleFence.impl
