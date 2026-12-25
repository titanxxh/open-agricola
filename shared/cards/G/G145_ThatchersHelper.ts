import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardStack } from '../helpers/card-state'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G145_ThatchersHelper'
const PILE = ['reed', 'wood', 'wood', 'reed', 'wood', 'reed'] as const

const listener: CardListenerRegistration = {
  id: 'G145-thatchers-helper-after-family-growth',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['family-growth'],
  scope: 'any',
  handler: context => {
    const top = getCardStack(context.ownerPlayer ?? context.player, CARD_ID).at(-1)
    if (!top) return
    const take = { type: 'leaf' as const, actionId: 'pop-card-stack', sourceCard: CARD_ID }
    return {
      flow: top === 'reed'
        ? { type: 'seq', optional: true, children: [payLeaf({ cardId: CARD_ID, cost: { food: 1 } }), take] }
        : { ...take, optional: true },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq',
      children: PILE.map(item => ({ type: 'leaf', actionId: 'push-to-card-stack', sourceCard: CARD_ID, params: { item } })),
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G145_ThatchersHelper = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Thatcher's Helper",
    deck: "G",
    number: 145,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <REED>, 1 <WOOD>, 1 <WOOD>, 1 <REED>, 1 <WOOD>, and 1 <REED> on this card. After each __Family Growth__ action (by any player), you can get the top Good; if you take <REED>, you must pay 1 <FOOD>."],
    cost: {},
    players: "3+",
  },
  presentation: { stack: true },
  impl: cardImpl,
})

export const G145_ThatchersHelper_impl = G145_ThatchersHelper.impl
