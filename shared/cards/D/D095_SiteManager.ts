import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookPhase } from '../../actions/hooks'
import type { CardCostCandidate, PaymentResourceKey, PaymentResourceMap } from '../../contract/types'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'
import { isMajorImprovementPlayable } from '../../actions/helpers/improvement-helpers'

const CARD_ID = 'D095_SiteManager'
const BUILDING_RESOURCES = ['wood', 'clay', 'stone', 'reed'] as const

const computeCostsListener: CardListenerRegistration = {
  id: 'D95-site-manager-compute-costs',
  cardIds: [CARD_ID],
  phases: ['computeCosts' as ActionHookPhase],
  actions: ['improvement'],
  deriveCardCostCandidate: (context: CardListenerContext, candidate: CardCostCandidate) => {
    if (context.actionCardId !== CARD_ID) return null
    if (!context.cardId) return null
    const derived: CardCostCandidate[] = []
    for (let mask = 1; mask < (1 << BUILDING_RESOURCES.length); mask += 1) {
      const resources: PaymentResourceMap = { ...candidate.resources }
      let changed = false
      for (let index = 0; index < BUILDING_RESOURCES.length; index += 1) {
        if ((mask & (1 << index)) === 0) continue
        const key = BUILDING_RESOURCES[index] as PaymentResourceKey
        const amount = resources[key] ?? 0
        if (amount <= 0) continue
        changed = true
        if (amount <= 1) {
          delete resources[key]
        } else {
          resources[key] = amount - 1
        }
        resources.food = (resources.food ?? 0) + 1
      }
      if (!changed) continue
      derived.push({
        resources,
        originalFeeIndex: candidate.originalFeeIndex,
        sources: [...candidate.sources, CARD_ID],
        ...(candidate.seasonalAdjustments ? { seasonalAdjustments: candidate.seasonalAdjustments } : {}),
      })
    }
    return derived.length > 0 ? derived : null
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, context) => {
      const build = { cardId: CARD_ID, actionId: 'improvement', actionContext: { trueAction: false }, params: { types: ['major'] } }
      if (!canStartGrantedAction(build, state, player, context?.actionHooks)) return
      const payable = state.availableMajorImprovements
        .some((id) => isMajorImprovementPlayable(state, player, id, CARD_ID, undefined, context?.actionHooks))
      return {
        type: 'leaf',
        actionId: 'improvement',
        sourceCard: CARD_ID,
        ...(payable ? {} : { optional: true }),
        actionContext: build.actionContext,
        params: build.params,
      }
    },
  },
  listeners: [computeCostsListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D095_SiteManager = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Site Manager',
    deck: 'D',
    number: 95,
    category: 'ACTIONS_BOOSTER',
    desc: [
        'When you play this card, immediately build a major improvement. When paying its cost, you can replace up to 1 building resource of each type with 1 <FOOD> each.',
      ],
    cost: {},
    players: '1+',
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const D095_SiteManager_impl = D095_SiteManager.impl
