import { defineMinorCard } from '../card-source'
import { isFullGrown } from '../../domain/fruit-trees'
import { getStableCountForCards } from '../../domain/stables'
import type { CardImpl } from '../registry'

const CARD_ID = 'W104_TreeCare'

const cardImpl = {
  prerequisiteCheck: player => getStableCountForCards(player) >= 2,
  effect: {
    id: CARD_ID,
    onStartHarvestFieldPhase: (_state, player) => (player.fruitTrees ?? []).some(tree => !isFullGrown(player, tree))
      ? {
          type: 'leaf', actionId: 'grow-fruit-trees', sourceCard: CARD_ID, optional: true,
          actionContext: { exactCost: { food: 1, max: 3 }, levels: 1, growingOnly: true, autoResolveSingleSelection: true },
        }
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W104_TreeCare = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Tree Care",
    deck: "W",
    number: 104,
    category: "FARM_PLANNER",
    desc: ["At the start of the Field Phase of each Harvest, you can pay 1/2/3 <FOOD> to grow 1/2/3 Fruit Trees by 1 level each, unless they are fully grown."],
    cost: {},
    prerequisite: "2 Stables",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W104_TreeCare_impl = W104_TreeCare.impl
