import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { countCanalsBuilt } from '../helpers/canal-events'
import type { CardGain } from '../helpers/card-gain'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W082_DrainageGrate'

const REWARD_BY_CANALS: Readonly<Record<number, CardGain>> = { 1: { food: 1 }, 2: { grain: 1 }, 3: { food: 1 } }

const listener: CardListenerRegistration = {
  id: 'W082-drainage-grate-after-canals',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['build-canals'],
  handler: context => {
    const reward = REWARD_BY_CANALS[countCanalsBuilt(context)]
    return reward && { flow: gainLeaf(CARD_ID, reward), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W082_DrainageGrate = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Drainage Grate",
    deck: "W",
    number: 82,
    category: "GOODS_PROVIDER",
    desc: ["Each time you build 1/2/3 Canals, you also get 1 <FOOD>/<GRAIN>/<FOOD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W082_DrainageGrate_impl = W082_DrainageGrate.impl
