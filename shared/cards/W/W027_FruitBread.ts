import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { isCookingHearthIdentityCard, isFireplaceIdentityCard } from '../helpers/card-type'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W027_FruitBread'

const listener: CardListenerRegistration = {
  id: 'W027-fruit-bread-after-bake',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['bake-bread'],
  handler: ({ ownActionEvents, actionEvents, player }) => {
    const baked = createEventQuery(ownActionEvents ?? actionEvents ?? []).has('resource.exchanged', ({ paid }) => (paid.grain ?? 0) > 0)
    if (!baked || !player.resources.fruit) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        optional: true,
        children: [
          {
            type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID,
            actionContext: { directTrade: { from: { fruit: 1 }, to: { food: 1 }, sourceId: CARD_ID } },
          },
          bonusVpLeaf(CARD_ID),
        ],
      },
    }
  },
}

const cardImpl = {
  prerequisiteCheck: player => [...player.improvements, ...player.minorPlayed]
    .some(id => isFireplaceIdentityCard(id) || isCookingHearthIdentityCard(id)),
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W027_FruitBread = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fruit Bread",
    deck: "W",
    number: 27,
    category: "POINTS_PROVIDER",
    desc: ["Each time you bake at least 1 <GRAIN>, you can also use this card to turn exactly 1 <FRUIT> into 1 <FOOD> and 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "Fireplace or Cooking Hearth",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W027_FruitBread_impl = W027_FruitBread.impl
