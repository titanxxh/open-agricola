import { defineOccupationCard } from '../card-source'
import { findTravelingPlayersSpace } from '../helpers/action-space-categories'
import { canStartAfterFee } from '../helpers/granted-action'
import type { CardImpl } from '../registry'
import { returnToSpaceLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'E152_BargainHunter'
const MINOR_ACTION_CONTEXT = { types: ['minor'], trueAction: false } as const

const cardImpl = {
  effect: {
  id: CARD_ID,
  onRoundStart: (state, player, context) => {
    const space = findTravelingPlayersSpace(state.actionSpaces)
    if (!space) return
    const minor = { cardId: CARD_ID, fee: { food: 1 }, actionId: 'improvement', actionContext: MINOR_ACTION_CONTEXT }
    if (!canStartAfterFee(minor, state, player, context?.actionHooks)) return
    return {
      type: 'seq',
      optional: true,
      children: [
        returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: space.id, cost: { food: 1 } }),
        {
          type: 'leaf',
          actionId: 'improvement',
          sourceCard: CARD_ID,
          actionContext: MINOR_ACTION_CONTEXT,
        },
      ],
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E152_BargainHunter = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Bargain Hunter',
    deck: 'E',
    number: 152,
    category: 'ACTIONS_BOOSTER',
    desc: ['At the start of each round, you can place 1 <FOOD> from your supply on the __Traveling Players__ accumulation space to play a minor improvement by paying its cost.'],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const E152_BargainHunter_impl = E152_BargainHunter.impl
