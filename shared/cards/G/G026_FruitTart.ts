import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { playerHasCardCapability } from '../helpers/card-type'
import type { CardImpl } from '../registry'

const CARD_ID = 'G026_FruitTart'
const listener: CardListenerRegistration = {
  id: 'G026-fruit-tart-before-seeds-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['grain-seeds', 'vegetable-seeds'],
  handler: () => ({
    flow: { type: 'leaf', actionId: 'bake-bread', optional: true, sourceCard: CARD_ID },
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  prerequisiteCheck: player => playerHasCardCapability(player, 'ovenIdentity'),
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G026_FruitTart = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fruit Tart",
    deck: "G",
    number: 26,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Grain Seeds__ or __Vegetable Seeds__ action space, you can also take a __Bake Bread__ action."],
    cost: { food: 1 },
    vp: 1,
    prerequisite: "Any Oven",
  },
  impl: cardImpl,
})

export const G026_FruitTart_impl = G026_FruitTart.impl
