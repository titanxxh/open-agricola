import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getCutFruitTrees } from '../helpers/fruit-tree-events'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W096_LargeScaleHarvest'

const listener: CardListenerRegistration = {
  id: 'W096-large-scale-harvest-after-cut',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['receive'],
  handler: context => {
    if (getCutFruitTrees(context).length < 2 || (context.player.cardStates[CARD_ID]?.counters?.usage ?? 0) === 0) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          { type: 'leaf', actionId: 'consume-card-counter', sourceCard: CARD_ID, params: { counter: 'usage', amount: 1 } },
          bonusVpLeaf(CARD_ID),
        ],
      },
    }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-counter', key: 'usage', value: 3 },
    }),
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W096_LargeScaleHarvest = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Large-Scale Harvest",
    deck: "W",
    number: 96,
    category: "POINTS_PROVIDER",
    desc: ["Immediately place 3 Usage Counters on this card. Each time you cut down at least 2 Fruit Trees at the same time, you can discard 1 of those Usage Counters to get 1 <SCORE>."],
    cost: { clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  presentation: { counters: ['usage'] },
  impl: cardImpl,
})

export const W096_LargeScaleHarvest_impl = W096_LargeScaleHarvest.impl
