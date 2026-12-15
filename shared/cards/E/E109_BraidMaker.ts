import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase } from '../../actions/hooks'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { filterAvailableMajorImprovementIds } from '../major/supply'
import type { CardCostCandidate } from '../../contract/types'
import { BASKETMAKER_IDS } from '../helpers/major-copies'
import type { CardImpl } from '../registry'

const CARD_ID = 'E109_BraidMaker'

const computeCostsListener: CardListenerRegistration = {
  id: 'E109-braid-maker-compute-costs-basket',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['improvement'],
  deriveCardCostCandidate: (context: CardListenerContext, candidate: CardCostCandidate) => {
    if (!context.cardId || !BASKETMAKER_IDS.includes(context.cardId)) return null
    if (candidate.sources.includes(CARD_ID)) return null
    return {
      resources: { stone: 1, reed: 1 },
      originalFeeIndex: candidate.originalFeeIndex,
      sources: [CARD_ID],
    }
  },
}

const cardImpl = {
  listeners: [computeCostsListener, {
    id: 'E109-braid-maker-minor-basket',
    cardIds: [CARD_ID], actions: ['improvement'], phases: ['computeChoiceCandidates'],
    handler: (context) => {
      const types = readImprovementTypes(context)
      if (types.length !== 1 || types[0] !== 'minor' || context.actionContext?.trueAction === false) return
      return { extraOptions: filterAvailableMajorImprovementIds(context.state, BASKETMAKER_IDS).map((id) => ({
        value: id, labelKey: `improvements.${id}.name`, sourceCard: CARD_ID,
      })) }
    },
  }],
  reaches: BASKETMAKER_IDS,
} satisfies CardImpl

export const E109_BraidMaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Braid Maker',
    deck: 'E',
    number: 109,
    category: 'FOOD_PROVIDER',
    desc: [
        "Each harvest, you can use this card to exchange 1 <REED> for 2 <FOOD>. You can build the  __Basketmaker's Workshop__ for 1 <REED> and 1 <STONE> even when taking a __Minor Improvement__ action. ",
      ],
    cost: {},
    players: '1+',
    waresSalesmanGains: [{ reed: 2 }],
    exchanges: [
        { from: { reed: 1 }, to: { food: 2 }, max: 1, triggers: ['harvest'] },
      ],
  },
  impl: cardImpl,
})

export const E109_BraidMaker_impl = E109_BraidMaker.impl
