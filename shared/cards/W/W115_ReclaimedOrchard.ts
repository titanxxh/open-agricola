import { defineMinorCard } from '../card-source'
import { isFullGrown } from '../../domain/fruit-trees'
import type { CardListenerRegistration } from '../card-listeners'
import { getCutFruitTrees } from '../helpers/fruit-tree-events'
import { canStartAfterFee } from '../helpers/granted-action'
import { payLeaf } from '../helpers/pay-gain-node'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W115_ReclaimedOrchard'
const FEE = { clay: 1 }

const listener: CardListenerRegistration = {
  id: 'W115-reclaimed-orchard-after-cut',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['receive'],
  handler: context => {
    const { state, player, actionHooks } = context
    if (isUsedThisRound(state, player, CARD_ID)) return
    const allowedTiles = getCutFruitTrees(context).filter(tree => isFullGrown(player, tree)).map(({ row, col }) => ({ row, col }))
    if (allowedTiles.length === 0) return
    const plow = { actionId: 'plow', actionContext: { trueAction: false, exactCost: {}, allowedTiles } }
    if (!canStartAfterFee({ cardId: CARD_ID, fee: FEE, ...plow }, state, player, actionHooks)) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          payLeaf({ cardId: CARD_ID, cost: FEE }),
          markUsedThisRoundLeaf(state, CARD_ID),
          { type: 'leaf', ...plow, sourceCard: CARD_ID },
        ],
      },
    }
  },
}

const cardImpl = {
  prerequisiteCheck: ({ canals = [] }) => canals.length >= 5,
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W115_ReclaimedOrchard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Reclaimed Orchard",
    deck: "W",
    number: 115,
    category: "FARM_PLANNER",
    desc: ["Once per Round, when you cut down a level-4 Fruit Tree, you can pay 1 <CLAY> to immediately plow 1 <FIELD> in that Farmyard space."],
    cost: {},
    prerequisite: "5 Canal tokens",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W115_ReclaimedOrchard_impl = W115_ReclaimedOrchard.impl
