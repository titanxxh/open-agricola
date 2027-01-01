import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getCutFruitTrees, wasCutByCard } from '../helpers/fruit-tree-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'W075_PruningShears'

const listener: CardListenerRegistration = {
  id: 'W075-pruning-shears-after-cut',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['receive'],
  handler: context => {
    const tree = getCutFruitTrees(context).find(cut => wasCutByCard(context, cut, CARD_ID))
    if (!tree) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'leaf', actionId: 'plant-fruit-trees', sourceCard: CARD_ID, optional: true,
        actionContext: {
          exactCost: { wood: 1, max: 1 }, allowedTiles: [{ row: tree.row, col: tree.col }], autoResolveSingleSelection: true,
        },
      },
    }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvest: (_state, player) => (player.fruitTrees?.length ?? 0) > 0
      ? {
          type: 'leaf', actionId: 'cut-fruit-trees', sourceCard: CARD_ID, optional: true,
          actionContext: { max: 1, autoResolveSingleSelection: true },
        }
      : undefined,
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W075_PruningShears = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Pruning Shears",
    deck: "W",
    number: 75,
    category: "FARM_PLANNER",
    desc: ["At the end of each Harvest, you can cut down exactly 1 Fruit Tree. If you do, you can pay 1 <WOOD> to immediately plant a new Fruit Tree in the same Farmyard space."],
    cost: { wood: 1, food: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W075_PruningShears_impl = W075_PruningShears.impl
