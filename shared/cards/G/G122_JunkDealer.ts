import { defineOccupationCard } from '../card-source'
import { BASE_ANIMAL_KEYS } from '../../contract/animals'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G122_JunkDealer'
const listener: CardListenerRegistration = {
  id: 'G122-junk-dealer-before-accumulation-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ space }) => {
    const clay = (space.gainPerRound.food ?? 0) > 0 ? 1 : 0
    const reed = BASE_ANIMAL_KEYS.some(animal => (space.gainPerRound[animal] ?? 0) > 0) ? 1 : 0
    if (clay + reed === 0) return
    return { flow: gainLeaf(CARD_ID, { clay, reed }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G122_JunkDealer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Junk Dealer",
    deck: "G",
    number: 122,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <FOOD>/Animal accumulation space, you also get 1 <CLAY>/<REED>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G122_JunkDealer_impl = G122_JunkDealer.impl
