import { defineMinorCard } from '../card-source'
import { positionKey } from '../../domain/farmyard-geometry'
import type { CardListenerRegistration } from '../card-listeners'
import { getPlantedFruitTreeTiles } from '../helpers/fruit-tree-events'
import { isUseOfSpace } from '../../domain/space'
import type { CardImpl } from '../registry'

const CARD_ID = 'W065_ManuredPit'

const TARGET_LEVEL = 2

const listener: CardListenerRegistration = {
  id: 'W065-manured-pit-after-planting',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['plant-fruit-trees'],
  handler: context => {
    if (!isUseOfSpace(context.actionContext, 'fruit-utilization')) return
    const saplings = new Set((context.player.fruitTrees ?? []).filter(({ wood }) => wood < TARGET_LEVEL).map(positionKey))
    const allowedTiles = getPlantedFruitTreeTiles(context).filter(tile => saplings.has(positionKey(tile)))
    if (allowedTiles.length === 0) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'leaf', actionId: 'grow-fruit-trees', sourceCard: CARD_ID, optional: true,
        actionContext: { exactCost: { food: 1 }, levels: 1, allowedTiles, autoResolveSingleSelection: true },
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W065_ManuredPit = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Manured Pit",
    deck: "W",
    number: 65,
    category: "FARM_PLANNER",
    desc: ["Each time you plant a Fruit Tree on the __Fruit Utilization__ action space, you can pay 1 <FOOD> to immediately grow that Fruit Tree to level 2."],
    cost: { clay: 3, stone: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W065_ManuredPit_impl = W065_ManuredPit.impl
