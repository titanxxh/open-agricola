import { defineMinorCard } from '../card-source'
import { isFullGrown } from '../../domain/fruit-trees'
import type { CardListenerRegistration } from '../card-listeners'
import { readCardExtraData } from '../helpers/card-state'
import { getCutFruitTrees } from '../helpers/fruit-tree-events'
import { canStartAfterFee } from '../helpers/granted-action'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W025_GraftingKnife'

const FEE = { fruit: 1 }

const listener: CardListenerRegistration = {
  id: 'W025-grafting-knife-after-cut',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['receive'],
  handler: context => {
    const { state, player, actionHooks } = context
    if (readCardExtraData<number>(player, CARD_ID, 'usedRound') === state.round) return
    const allowedTiles = getCutFruitTrees(context).filter(tree => isFullGrown(player, tree)).map(({ row, col }) => ({ row, col }))
    if (allowedTiles.length === 0) return
    const actionId = 'plant-fruit-trees'
    const actionContext = { exactCost: { max: 1 }, allowedTiles, autoResolveSingleSelection: true }
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, actionId, actionContext }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: FEE }),
          {
            type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'usedRound', value: state.round },
          },
          { type: 'leaf', actionId, sourceCard: CARD_ID, actionContext },
        ],
      },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W025_GraftingKnife = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Grafting Knife",
    deck: "W",
    number: 25,
    category: "FARM_PLANNER",
    desc: ["Once per Round, when you cut down a level-4 Fruit Tree, you can pay 1 <FRUIT> to immediately plant a new level-1 Fruit Tree in the same Farmyard space."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W025_GraftingKnife_impl = W025_GraftingKnife.impl
