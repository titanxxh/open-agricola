import { defineMinorCard } from '../card-source'
import { getAssignedAnimalsByType } from '../../domain/animals'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W126_SwineFattening'

const listener: CardListenerRegistration = {
  id: 'W126-swine-fattening-after-pig-market',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: ['pig-market'],
  handler: ({ state, player }) => {
    const boar = getAssignedAnimalsByType(player, state).boar
    if (boar === 0 || (player.resources.fruit ?? 0) < boar) return
    return { flow: gainLeaf(CARD_ID, { food: boar }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W126_SwineFattening = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Swine Fattening",
    deck: "W",
    number: 126,
    category: "FOOD_PROVIDER",
    desc: ["Each time after you use the __Pig Market__ accumulation space, if you then have at least as much <FRUIT> in your supply as you have <PIG> on your Farm, you immediately get 1 <FOOD> per <PIG> that you have."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W126_SwineFattening_impl = W126_SwineFattening.impl
