import { defineMinorCard } from '../card-source'
import { animalKeysForState } from '../../contract/animals'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F047_SausageGrinder'
const listener: CardListenerRegistration = {
  id: 'F047-sausage-grinder-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange'],
  handler: context => {
    const food = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.gained.food ?? 0) > 0)
      .reduce((sum, event) => sum + animalKeysForState(context.state).reduce((count, animal) => count + (event.paid[animal] ?? 0), 0), 0)
    if (food === 0) return
    return { flow: gainLeaf(CARD_ID, { food }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F047_SausageGrinder = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Sausage Grinder",
    deck: "F",
    number: 47,
    category: "FOOD_PROVIDER",
    desc: ["From now on, you get 1 additional <FOOD> for each Animal that you turn into <FOOD>."],
    cost: { stone: 2 },
    vp: 1,
  },
  impl: cardImpl,
})

export const F047_SausageGrinder_impl = F047_SausageGrinder.impl
