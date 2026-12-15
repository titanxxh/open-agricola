import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { COOKING_HEARTH_IDS, FIREPLACE_IDS, OVEN_IDS } from '../helpers/major-copies'
import type { CardImpl } from '../registry'

const CARD_ID = 'E095_Miller'
const BAKING_IMPROVEMENT_IDS = [
  ...FIREPLACE_IDS,
  ...COOKING_HEARTH_IDS,
  ...OVEN_IDS,
  'D059_EarthOven',
  'A060_OrientalFireplace',
  'D025_WitchesDanceFloor',
  'D064_BakingCourse',
  'E063_IronOven',
  'E064_SimpleOven',
]

const opponentGrainSeedsListener: CardListenerRegistration = {
  id: 'E95-miller-opponent-grain-seeds',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['after'],
  scope: 'opponent',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'grain-seeds') return
    return {
      flow: {
        type: 'leaf',
        actionId: 'bake-bread',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { trueAction: false },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf',
      actionId: 'improvement',
      optional: true,
      sourceCard: CARD_ID,
      actionContext: { trueAction: false },
      params: { types: ['major', 'minor'], allowedPurchases: BAKING_IMPROVEMENT_IDS },
    }),
  },
  listeners: [opponentGrainSeedsListener],
  reaches: BAKING_IMPROVEMENT_IDS,
} satisfies CardImpl

export const E095_Miller = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Miller',
    deck: 'E',
    number: 95,
    category: 'ACTION_-_MAJOR_IMPROVEMENT',
    desc: [
        'You can immediately build a <BAKE>-improvement by paying its cost. Each time another player uses the __Grain Seeds__ action space, you can take a __Bake Bread__ action.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const E095_Miller_impl = E095_Miller.impl
