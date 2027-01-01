import { defineMinorCard } from '../card-source'
import type { PlayerState } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'W124_WattleFence'

const countTrees = ({ fruitTrees = [] }: Readonly<PlayerState>) => fruitTrees.length

const cardImpl = {
  effect: { id: CARD_ID, getRuleContributions: player => ({ freeFencesPerBuildAction: countTrees(player) }) },
  listeners: [{
    id: 'W124-wattle-fence-discount',
    cardIds: [CARD_ID],
    actions: ['fence'],
    phases: ['computeCosts'],
    fenceCostVariesBy: 'nothing',
    handler: ({ player }) => countTrees(player) === 0 ? undefined : {
      trades: [{ from: {}, to: { wood: 1 }, max: countTrees(player), scope: 'action', source: CARD_ID, sourceId: CARD_ID }],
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
