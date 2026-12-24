import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getAccumulationCollection } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F124_GemHunter'

const listener: CardListenerRegistration = {
  id: 'F124-gem-hunter-after-collect-clay',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['collect'],
  handler: context => {
    const clay = getAccumulationCollection(context)?.resources.clay ?? 0
    if (clay <= 0) return
    return {
      flow: gainLeaf(CARD_ID, clay < 3 ? { stone: 1, food: 1 } : { stone: 1 }),
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F124_GemHunter = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Gem Hunter",
    deck: "F",
    number: 124,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you take <CLAY> from an accumulation space, you also get 1 <STONE>. If you took less than 3 <CLAY>, you also get 1 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F124_GemHunter_impl = F124_GemHunter.impl
