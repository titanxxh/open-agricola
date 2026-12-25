import { defineMinorCard } from '../card-source'
import { animalKeysForState } from '../../contract/animals'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H055_Slaughterhouse'
const listener: CardListenerRegistration = {
  id: 'H055-slaughterhouse-after-opponent-exchange',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange'],
  scope: 'opponent',
  mandatory: true,
  handler: context => {
    const turned = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .has('resource.exchanged', event => (event.gained.food ?? 0) > 0
        && animalKeysForState(context.state).some(animal => (event.paid[animal] ?? 0) > 0))
    if (!turned) return
    return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    computeHarvestFeedingOrderPriority: () => 1,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H055_Slaughterhouse = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Slaughterhouse",
    deck: "H",
    number: 55,
    category: "FOOD_PROVIDER",
    desc: ["Each time another player turns Animals into <FOOD>, you get exactly 1 <FOOD>. In the Feeding Phase of each Harvest, you are the last player to take a Turn."],
    cost: { clay: 1, stone: 2 },
    vp: 2,
  },
  impl: cardImpl,
})

export const H055_Slaughterhouse_impl = H055_Slaughterhouse.impl
