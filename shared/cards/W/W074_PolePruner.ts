import { defineMinorCard } from '../card-source'
import { getTreeFruit, isHarvestReap } from '../../actions/helpers/reap-listener'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W074_PolePruner'

const listener: CardListenerRegistration = {
  id: 'W074-pole-pruner-after-reap',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['reap'],
  handler: context => {
    const { state, player } = context
    const wood = getStoredResource(player, CARD_ID, 'cider')
    if (wood === 0 || !isHarvestReap(context) || getTreeFruit(context) === 0 || isUsedThisRound(state, player, CARD_ID)) return
    return {
      sourceCard: CARD_ID,
      flow: { type: 'seq', children: [markUsedThisRoundLeaf(state, CARD_ID), gainLeaf(CARD_ID, { wood })] },
    }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvest: (_state, player) => player.resources.cider
      ? { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, optional: true, params: { fromPlayerSupply: true, cider: 1 } }
      : undefined,
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W074_PolePruner = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Pole Pruner",
    deck: "W",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of each Harvest, you can place 1 <CIDER> on this card. Once per Harvest, when you get <FRUIT> from at least 1 Fruit Tree, you also get 1 <WOOD> for each <CIDER> on this card."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  presentation: { counters: ['cider'] },
  impl: cardImpl,
})

export const W074_PolePruner_impl = W074_PolePruner.impl
