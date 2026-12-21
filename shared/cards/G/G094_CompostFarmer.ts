import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'G094_CompostFarmer'

const SPACE_IDS = new Set(['farmland', 'cultivation'])

const listener: CardListenerRegistration = {
  id: 'G094-compost-farmer-before-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['farmland', 'cultivation'],
  handler: context => {
    if (!SPACE_IDS.has(context.space?.id ?? '')) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'stables',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { max: 1, exactCost: { wood: 1, max: 1 } },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G094_CompostFarmer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Compost Farmer",
    deck: "G",
    number: 94,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Farmland__ or __Cultivation__ action space, you can also build exactly 1 <STABLE> for 1 <WOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G094_CompostFarmer_impl = G094_CompostFarmer.impl
