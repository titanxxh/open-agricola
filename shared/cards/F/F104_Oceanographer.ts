import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardStack } from '../helpers/card-state'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'F104_Oceanographer'
const PILE = ['vegetable', 'stone', 'grain', 'clay', 'wood'] as const

const listener: CardListenerRegistration = {
  id: 'F104-oceanographer-after-plow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['plow'],
  handler: context => {
    const plowed = getActionFarmOperations(context)
      ?.reduce((count, operation) => count + (operation.kind === 'plow' ? operation.positions.length : 0), 0) ?? 0
    if (plowed !== 1 || getCardStack(context.player, CARD_ID).length === 0) return
    return {
      flow: { type: 'leaf', actionId: 'pop-card-stack', optional: true, sourceCard: CARD_ID },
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

export const F104_Oceanographer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Oceanographer",
    deck: "F",
    number: 104,
    category: "GOODS_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <VEGETABLE>, 1 <STONE>, 1 <GRAIN>, 1 <CLAY>, and 1 <WOOD> on this card. Each time you plow exactly 1 <FIELD>, you can also take the top Good from the pile."],
    cost: {},
    players: "1+",
  },
  presentation: { stack: true },
  impl: cardImpl,
})

export const F104_Oceanographer_impl = F104_Oceanographer.impl
