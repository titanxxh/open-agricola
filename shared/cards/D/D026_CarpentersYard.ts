import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { JOINERY_IDS, WELL_IDS } from '../helpers/major-copies'
import type { CardImpl } from '../registry'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { parseImprovementChoice } from '../../actions/helpers/improvement-helpers'
import { filterAvailableMajorImprovementIds } from '../major/supply'

const CARD_ID = 'D026_CarpentersYard'
const ALLOWED_CARDS = [...WELL_IDS, ...JOINERY_IDS]

const afterImprovementListener: CardListenerRegistration = {
  id: 'D26-carpenters-yard-immediately-after-improvement',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter' as ActionHookPhase],
  actions: ['improvement'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.trueAction === false || context.actionContext?.trueAction === false) return
    if (!readImprovementTypes(context).includes('major')) return
    const playedCardId = parseImprovementChoice(context.choice ?? '').id
    if (!playedCardId || !ALLOWED_CARDS.includes(playedCardId)) return

    const otherCopies = WELL_IDS.includes(playedCardId) ? JOINERY_IDS : WELL_IDS
    const allowedPurchases = filterAvailableMajorImprovementIds(context.state, otherCopies)
    if (allowedPurchases.length === 0) return

    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          {
            type: 'leaf',
            actionId: 'improvement',
            sourceCard: CARD_ID,
            actionContext: { trueAction: false },
            params: {
              allowedPurchases,
              types: ['major'],
            },
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [afterImprovementListener, {
    id: 'D26-carpenters-yard-minor-candidates',
    cardIds: [CARD_ID], actions: ['improvement'], phases: ['computeChoiceCandidates'],
    handler: (context) => {
      const types = readImprovementTypes(context)
      if (types.length !== 1 || types[0] !== 'minor' || context.actionContext?.trueAction === false) return
      return { extraOptions: filterAvailableMajorImprovementIds(context.state, ALLOWED_CARDS).map((id) => ({
        value: id, labelKey: `improvements.${id}.name`, sourceCard: CARD_ID,
      })) }
    },
  }],
  reaches: ALLOWED_CARDS as readonly string[],
} satisfies CardImpl

export const D026_CarpentersYard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Carpenter's Yard",
    deck: 'D',
    number: 26,
    category: 'ACTIONS_BOOSTER',
    desc: ['You can build the __Joinery__ and __Well__ major improvement even when taking a __Minor Improvement__ action, or you can build both with a single __Major Improvement__ action.'],
    cost: { wood: 1, reed: 1 },
    vp: 1,
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const D026_CarpentersYard_impl = D026_CarpentersYard.impl
