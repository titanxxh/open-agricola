import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import type { CardListenerRegistration } from '../card-listeners'
import { countFruitTurnedInto } from '../helpers/fruit-exchange'
import type { CardImpl } from '../registry'

const CARD_ID = 'W106_HandPress'

const press = (amount: number): ActionFlow => ({
  type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID,
  actionContext: { directTrade: { from: { fruit: amount }, to: { cider: amount }, sourceId: CARD_ID } },
})

const listener: CardListenerRegistration = {
  id: 'W106-hand-press-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange', 'bake-bread'],
  handler: context => {
    const most = Math.min(countFruitTurnedInto(context, 'food'), context.player.resources.fruit ?? 0)
    if (most === 0) return
    const children = Array.from({ length: most }, (_, index) => press(index + 1))
    return { sourceCard: CARD_ID, flow: { ...(children.length === 1 ? children[0]! : { type: 'xor', children }), optional: true } }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W106_HandPress = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Hand Press",
    deck: "W",
    number: 106,
    category: "GOODS_PROVIDER",
    desc: ["For each <FRUIT> that you turn into <FOOD>, you can turn exactly 1 additional <FRUIT> into 1 <CIDER>."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W106_HandPress_impl = W106_HandPress.impl
