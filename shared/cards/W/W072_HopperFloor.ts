import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { getStableCountForCards } from '../../domain/stables'
import type { CardListenerRegistration } from '../card-listeners'
import { isMillSpace } from '../helpers/action-space-categories'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'W072_HopperFloor'
const GOODS = ['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable', 'fruit'] as const

const listener: CardListenerRegistration = {
  id: 'W072-hopper-floor-after-mill-space',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  mandatory: true,
  handler: ({ space, player }) => {
    if (!isMillSpace(space)) return
    const children = GOODS.filter(good => getStoredResource(player, CARD_ID, good) > 0)
      .map((good): ActionFlow => ({ type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { [good]: 1 } }))
    if (children.length === 0) return
    return { sourceCard: CARD_ID, flow: children.length === 1 ? children[0]! : { type: 'xor', children } }
  },
}

const cardImpl = {
  prerequisiteCheck: player => getStableCountForCards(player) >= 1,
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: Object.fromEntries(GOODS.map(good => [good, 1])),
    }),
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W072_HopperFloor = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Hopper Floor",
    deck: "W",
    number: 72,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, immediately place 1 Building Resource and 1 Crop of each type on this card. Each time after you use a Mill action space, you also get 1 Good of your choice from this card."],
    cost: {},
    prerequisite: "1 Stable",
    requiresIrrigation: true,
  },
  presentation: { counters: ['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable', 'fruit'] },
  impl: cardImpl,
})

export const W072_HopperFloor_impl = W072_HopperFloor.impl
