import { defineMinorCard } from '../card-source'
import { getFruitTreeTilesInReach } from '../../domain/fruit-trees'
import type { CardImpl } from '../registry'

const CARD_ID = 'W033_GraftingScion'

const cardImpl = {
  prerequisiteCheck: player => player.fruitTrees?.length === 0 && getFruitTreeTilesInReach(player, 1).length > 0,
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'plant-fruit-trees', sourceCard: CARD_ID,
      actionContext: { exactCost: { max: 1 }, treeLevel: 3, autoResolveSingleSelection: true },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W033_GraftingScion = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Grafting Scion",
    deck: "W",
    number: 33,
    category: "FARM_PLANNER",
    desc: ["Immediately plant a level-3 Fruit Tree. (The Fruit Tree costs you nothing but you must pay the cost shown on this card.)"],
    cost: { stone: 1 },
    passing: true,
    prerequisite: "No Fruit Trees",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W033_GraftingScion_impl = W033_GraftingScion.impl
