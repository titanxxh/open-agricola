import { defineMinorCard } from '../card-source'
import { getTreeFruit } from '../../actions/helpers/reap-listener'
import type { CardListenerRegistration } from '../card-listeners'
import { sumResourceMovedToPlayer } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W036_FellingAxe'

const listener: CardListenerRegistration = {
  id: 'W036-felling-axe-tree-fruit',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['reap', 'gain'],
  mandatory: true,
  handler: context => {
    const wood = context.actionId === 'reap'
      ? getTreeFruit(context)
      : sumResourceMovedToPlayer(context.ownActionEvents ?? context.actionEvents, 'fruit', context.player.id,
        event => event.yieldSource === 'fruitTree')
    if (wood > 0) return { flow: gainLeaf(CARD_ID, { wood }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W036_FellingAxe = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Felling Axe",
    deck: "W",
    number: 36,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["For each <FRUIT> that you get from a Fruit Tree, you also get 1 <WOOD>."],
    cost: { stone: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W036_FellingAxe_impl = W036_FellingAxe.impl
