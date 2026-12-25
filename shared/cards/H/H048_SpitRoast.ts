import { defineMinorCard } from '../card-source'
import { animalKeysForState } from '../../contract/animals'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { readCardExtraData } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H048_SpitRoast'
const listener: CardListenerRegistration = {
  id: 'H048-spit-roast-after-feeding-exchange',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange'],
  handler: context => {
    if (context.state.roundPhase !== 'feeding') return
    if (readCardExtraData(context.player, CARD_ID, 'usedRound') === context.state.round) return
    const animals = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.gained.food ?? 0) > 0)
      .reduce((sum, event) => sum + animalKeysForState(context.state).reduce((count, animal) => count + (event.paid[animal] ?? 0), 0), 0)
    if (animals === 0) return
    return {
      flow: {
        type: 'seq',
        children: [
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'usedRound', value: context.state.round },
          },
          gainLeaf(CARD_ID, { food: 1 }),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H048_SpitRoast = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Spit Roast",
    deck: "H",
    number: 48,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of each Harvest, if you turn at least 1 Animal into <FOOD>, you get 1 additional <FOOD>."],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const H048_SpitRoast_impl = H048_SpitRoast.impl
