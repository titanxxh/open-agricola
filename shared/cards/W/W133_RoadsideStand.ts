import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { payGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W133_RoadsideStand'
const CROPS = ['grain', 'vegetable'] as const

const listener: CardListenerRegistration = {
  id: 'W133-roadside-stand-after-bake',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['bake-bread'],
  requiresTrueAction: true,
  handler: ({ player }) => {
    const children = CROPS.filter(crop => player.resources[crop] > 0)
      .map(crop => payGainFlow({ cardId: CARD_ID, cost: { [crop]: 1 }, gain: { cider: 1 } }))
    if (children.length === 0) return
    return { sourceCard: CARD_ID, flow: children.length === 1 ? children[0]! : { type: 'xor', optional: true, children } }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W133_RoadsideStand = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Roadside Stand",
    deck: "W",
    number: 133,
    category: "GOODS_PROVIDER",
    desc: ["Each time you take a __Bake Bread__ action, you can use this card to exchange exactly 1 <GRAIN> or 1 <VEGETABLE> for 1 <CIDER>."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W133_RoadsideStand_impl = W133_RoadsideStand.impl
