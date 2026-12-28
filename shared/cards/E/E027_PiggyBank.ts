import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { CardCostCandidate } from '../../contract/types'
import { isCardFlagged } from '../helpers/card-state'
import { isMajorCardId } from '../helpers/card-type'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'E027_PiggyBank'
const FOOD_KEY = 'food'

const FOOD_THRESHOLD = 6
const FREE_MAJOR = { types: ['major'], trueAction: false, exactCost: {} }

const anytimeListener: CardListenerRegistration = {
  id: 'E27-piggy-bank-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  preScoring: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const foodOnCard = context.player.cardStates?.[CARD_ID]?.counters?.[FOOD_KEY] ?? 0
    if (foodOnCard < FOOD_THRESHOLD) return
    if (isCardFlagged(context.player, CARD_ID)) return
    if (!canStartGrantedAction({ cardId: CARD_ID, actionId: 'improvement', actionContext: FREE_MAJOR }, context.state, context.player, context.actionHooks)) return

    return {
      flow: {
        type: 'seq',
        children: [
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
          {
            type: 'leaf',
            actionId: 'consume-card-counter',
            params: { counter: FOOD_KEY, amount: FOOD_THRESHOLD },
            sourceCard: CARD_ID,
          },
          {
            type: 'leaf',
            actionId: 'improvement',
            sourceCard: CARD_ID,
            actionContext: FREE_MAJOR,
          },
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: false } },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const computeCostsListener: CardListenerRegistration = {
  id: 'E27-piggy-bank-compute-costs',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['improvement'],
  deriveCardCostCandidate: (context: CardListenerContext, candidate: CardCostCandidate) => {
    if (!isCardFlagged(context.player, CARD_ID)) return null
    if (!context.cardId || !isMajorCardId(context.cardId)) return null
    if (candidate.sources.includes(CARD_ID)) return null
    return {
      resources: {},
      originalFeeIndex: candidate.originalFeeIndex,
      sources: [CARD_ID],
    }
  },
}

const cardImpl = {
  listeners: [anytimeListener, computeCostsListener],
  effect: {
  id: CARD_ID,
  getStatePresentation: player => ({
    infobox: `${player.cardStates[CARD_ID]?.counters?.[FOOD_KEY] ?? 0} / ${FOOD_THRESHOLD}`,
  }),
  onAllWorkersPlaced: (_state, player) => {
    if ((player.resources.food ?? 0) < 1) return

    return {
      type: 'seq',
      optional: true,
      children: [
        {
          type: 'leaf',
          actionId: 'pay',
          params: { food: 1 },
          sourceCard: CARD_ID,
        },
        {
          type: 'leaf',
          actionId: 'store-on-card',
          params: { [FOOD_KEY]: 1 },
          sourceCard: CARD_ID,
        },
      ],
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E027_PiggyBank = defineMinorCard({
  presentation: { counters: ['food'] },
  meta: {
    id: CARD_ID,
    name: 'Piggy Bank',
    deck: 'E',
    number: 27,
    desc: ['At the end of each work phase, you can place 1 <FOOD> on this card, irretrievably. At any time, you can discard 6 <FOOD> from this card to build a major improvement at no cost.'],
    cost: {},
    category: 'ACTIONS_BOOSTER',
  },
  impl: cardImpl,
})

export const E027_PiggyBank_impl = E027_PiggyBank.impl
