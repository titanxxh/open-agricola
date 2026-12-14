import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'

const CARD_ID = 'E130_Overachiever'
const WISH_SPACES = new Set(['wish-children', 'urgent-wish-children', 'modest-wish-children-56'])
// Revised Edition appendix, p. 6: resources are building resources and crops.
const DISCOUNT_RESOURCES = ['wood', 'clay', 'stone', 'reed', 'grain', 'vegetable'] as const

const beforeWishChildrenListener: CardListenerRegistration = {
  id: 'E130-overachiever-before-wish-children',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!WISH_SPACES.has(context.space?.id ?? '')) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'improvement',
        optional: true,
        promptKey: 'ui.interactionOverachieverImprovement',
        sourceCard: CARD_ID,
        actionContext: { types: ['major', 'minor'], trueAction: false },
      },
      sourceCard: CARD_ID,
    }
  },
}

const computeCostsListener: CardListenerRegistration = {
  id: 'E130-overachiever-compute-costs',
  cardIds: [CARD_ID],
  phases: ['computeCosts'],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.actionCardId !== CARD_ID) return
    return {
      bonuses: [{
        choices: DISCOUNT_RESOURCES.map((res) => ({
          discount: { [res]: 1 },
        })),
        optional: false,
        sources: [CARD_ID],
      }],
    }
  },
}

const cardImpl = {
  listeners: [beforeWishChildrenListener, computeCostsListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E130_Overachiever = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Overachiever",
    deck: "E",
    number: 130,
    category: "ACTION_-_IMPROVEMENTS_OR_OCCUPATIONS",
    desc: ['Each time you use a __Wish for Children__ action space, you can play 1 additional improvement by paying its cost minus 1 resource of your choice.'],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const E130_Overachiever_impl = E130_Overachiever.impl
