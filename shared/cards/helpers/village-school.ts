import { PaymentSolver } from '../../actions/payment'
import type {
  Bonus,
  ComplexCost,
  PaymentResourceMap,
  PlayerState,
  TurnScopeProjection,
} from '../../contract/types'
import { isPaymentResourceKey } from '../../contract/resource-keys'
import { payLeaf } from './pay-gain-node'
import { isUsedThisTurnOrGap, markUsedThisTurnOrGapLeaf } from './turn-token'
import type { CardImpl } from '../registry'
import { registerHandDiscard } from './hand-discard'

const BUILDING_RESOURCES = ['wood', 'clay', 'reed', 'stone'] as const

const readStandalonePayCost = (
  params: Record<string, unknown> | undefined,
): PaymentResourceMap | ComplexCost | undefined => {
  if (!params || params.costType !== undefined) return undefined
  if ('cost' in params && params.cost && typeof params.cost === 'object') {
    return params.cost as PaymentResourceMap | ComplexCost
  }
  const keys = Object.keys(params)
  if (keys.length > 0 && keys.every(isPaymentResourceKey)) {
    return params as PaymentResourceMap
  }
  return undefined
}

export const villageSchoolImpl = (cardId: string): CardImpl => {
  const { canDiscard, discardLeaf } = registerHandDiscard(cardId)

  const OPTIONAL_DISCOUNT_BONUS: Bonus = {
    choices: BUILDING_RESOURCES.map((resource) => ({ discount: { [resource]: 1 } })),
    optional: true,
    choiceAffectsState: true,
    sources: [cardId],
  }

  const MANDATORY_DISCOUNT_BONUS: Bonus = {
    ...OPTIONAL_DISCOUNT_BONUS,
    optional: false,
  }

  const hasBuildingResourceInCost = (cost: PaymentResourceMap | ComplexCost): boolean => {
    if (!PaymentSolver.isComplexCost(cost)) {
      return BUILDING_RESOURCES.some((resource) => (cost[resource] ?? 0) > 0)
    }
    if (cost.bonuses?.some((bonus) => bonus.sources?.includes(cardId))) return false
    const maps = [cost.fee, cost.unitFee, ...(cost.fees ?? [])]
    return maps.some((entry) => entry && BUILDING_RESOURCES.some((resource) => (entry[resource] ?? 0) > 0))
  }

  const buildDiscountedStandaloneCost = (cost: PaymentResourceMap | ComplexCost): ComplexCost =>
    PaymentSolver.isComplexCost(cost)
      ? { ...cost, bonuses: [...(cost.bonuses ?? []), MANDATORY_DISCOUNT_BONUS] }
      : { fee: { ...cost }, bonuses: [MANDATORY_DISCOUNT_BONUS] }

  const canUse = (player: PlayerState, excludedCardId?: string, projection?: TurnScopeProjection): boolean =>
    canDiscard(player, excludedCardId) && !isUsedThisTurnOrGap(player, cardId, projection)

  return {
    listeners: [
      {
        id: `${cardId}-compute-costs`,
        cardIds: [cardId],
        actions: ['construct', 'renovate-house', 'fence', 'stables', 'improvement', 'occupation'],
        phases: ['computeCosts'],
        fenceCostVariesBy: 'nothing',
        handler: (context) => {
          if (!canUse(context.player, context.cardId, context.turnScopeProjection)) return
          return { bonuses: [OPTIONAL_DISCOUNT_BONUS] }
        },
      },
      {
        id: `${cardId}-standalone-pay`,
        cardIds: [cardId],
        actions: ['pay'],
        phases: ['isDoable', 'computeReplace'],
        handler: (context) => {
          if (context.actionContext?.checkedReplaceAction === true) return
          if (!canUse(context.player, undefined, context.turnScopeProjection)) return
          const rawCost = readStandalonePayCost(context.params)
          if (!rawCost || !hasBuildingResourceInCost(rawCost)) return
          const discounted = buildDiscountedStandaloneCost(rawCost)
          const playerIndex = context.state.players.indexOf(context.player)
          if (playerIndex < 0) return
          const affordable = PaymentSolver.hasPaymentOption(context.state, playerIndex, discounted, {
            actionId: 'pay',
            costType: 'none',
          })
          if (!affordable) return
          if (context.phase === 'isDoable') {
            return context.doable ? undefined : { doable: true }
          }
          const baseParams = context.params && 'cost' in context.params ? context.params : {}
          const discountedLeaf = payLeaf({
            cardId: context.sourceCard ?? cardId,
            cost: discounted,
            choiceLabelKey: `cards.${cardId}.name`,
          })
          return {
            decline: true,
            sourceCard: cardId,
            alternativeFlow:
              discountedLeaf.type === 'leaf' && Object.keys(baseParams).length > 0
                ? { ...discountedLeaf, params: { ...baseParams, ...discountedLeaf.params } }
                : discountedLeaf,
          }
        },
      },
      {
        id: `${cardId}-after-pay`,
        cardIds: [cardId],
        actions: ['pay'],
        phases: ['after'],
        mandatory: true,
        handler: (context) => {
          const payment = context.eventQuery.find(
            'resource.paid',
            (event) => event.bonusSources?.includes(cardId) === true,
          )
          if (!payment) return
          return {
            sourceCard: cardId,
            flow: {
              type: 'seq',
              children: [
                markUsedThisTurnOrGapLeaf(context.player, cardId),
                discardLeaf(payment.sourceCardId),
              ],
            },
          }
        },
      },
    ],
  }
}
