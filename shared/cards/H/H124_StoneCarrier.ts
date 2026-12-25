import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isResourceMarketSpaceId } from '../helpers/action-space-categories'
import { gainLeaf, payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H124_StoneCarrier'
const listener: CardListenerRegistration = {
  id: 'H124-stone-carrier-before-stone-or-market',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ player, space }) => {
    if ((space.gainPerRound.stone ?? 0) > 0) return { flow: gainLeaf(CARD_ID, { stone: 1 }), sourceCard: CARD_ID }
    if (!isResourceMarketSpaceId(space.id) || player.resources.food < 1) return
    return payGainNode({ cardId: CARD_ID, cost: { food: 1 }, gain: { stone: 1 } })
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { stone: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H124_StoneCarrier = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Stone Carrier",
    deck: "H",
    number: 124,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately, and each time you use a <STONE> accumulation space, you get 1 additional <STONE>. On the __Resource Market__ action space (with 3+ players), you can buy 1 additional <STONE> for 1 <FOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const H124_StoneCarrier_impl = H124_StoneCarrier.impl
