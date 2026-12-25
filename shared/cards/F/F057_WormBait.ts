import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F057_WormBait'
const farmlandListener: CardListenerRegistration = {
  id: 'F057-worm-bait-before-farmland',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['farmland'],
  handler: () => ({
    flow: { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 2 } },
    sourceCard: CARD_ID,
  }),
}

const fishingListener: CardListenerRegistration = {
  id: 'F057-worm-bait-before-fishing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fishing'],
  handler: ({ player }) => {
    const food = getStoredResource(player, CARD_ID, 'food')
    if (food === 0) return
    return {
      flow: { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { food } },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [farmlandListener, fishingListener],
  effect: {
    id: CARD_ID,
    onStartHarvest: (_state, player) => {
      if (getStoredResource(player, CARD_ID, 'food') === 0) return
      return {
        type: 'leaf',
        actionId: 'special-effect',
        sourceCard: CARD_ID,
        params: { kind: 'increment-counter', key: 'food', amount: -1 },
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F057_WormBait = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Worm Bait",
    deck: "F",
    number: 57,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Farmland__ action space, add 2 <FOOD> from the general supply to this card. You get the <FOOD> on this card when you use the __Fishing__ accumulation space. Each Harvest, return 1 <FOOD> from this card to the general supply."],
    cost: {},
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const F057_WormBait_impl = F057_WormBait.impl
