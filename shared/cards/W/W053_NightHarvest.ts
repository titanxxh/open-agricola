import { defineMinorCard } from '../card-source'
import { isFullGrown } from '../../domain/fruit-trees'
import type { CardListenerRegistration } from '../card-listeners'
import { getCutFruitTrees } from '../helpers/fruit-tree-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W053_NightHarvest'

const listener: CardListenerRegistration = {
  id: 'W053-night-harvest-after-cut',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['receive'],
  mandatory: true,
  handler: context => {
    const { state, player } = context
    if (state.roundPhase !== 'field' && state.roundPhase !== 'harvest') return
    if (!state.harvestReapSummary?.[player.id] || state.harvestBreedSummary || isUsedThisRound(state, player, CARD_ID)) return
    if (!getCutFruitTrees(context).some(tree => isFullGrown(player, tree))) return
    return {
      sourceCard: CARD_ID,
      flow: { type: 'seq', children: [markUsedThisRoundLeaf(state, CARD_ID), gainLeaf(CARD_ID, { fruit: 1 })] },
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W053_NightHarvest = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Night Harvest",
    deck: "W",
    number: 53,
    category: "CROP_PROVIDER",
    desc: ["In the Field Phase of each Harvest, if you cut down a level-4 Fruit Tree, you get 1 additional <FRUIT>."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W053_NightHarvest_impl = W053_NightHarvest.impl
