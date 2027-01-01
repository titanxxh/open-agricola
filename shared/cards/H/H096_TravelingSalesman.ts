import { defineOccupationCard } from '../card-source'
import type { ActionFlow, PaymentResourceMap } from '../../contract/types'
import { improvementAction, readAllowedPurchases, readImprovementTypes } from '../../actions/effects/improvement'
import { improvementExactCost } from '../../actions/helpers/improvement-helpers'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { getAvailableMajorImprovementIds } from '../major/supply'
import type { CardImpl } from '../registry'

const CARD_ID = 'H096_TravelingSalesman'

const SWAPPED = 'travelingSalesmanSwapped'

const isOpenPlay = (context: CardListenerContext) =>
  context.actionContext?.[SWAPPED] !== true && !Array.isArray(context.params?.allowedPurchases)

const swappedPlay = (context: CardListenerContext, keepMinimum: boolean) => {
  const minimum = keepMinimum ? context.actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined : undefined
  const exactCost = improvementExactCost(context)
  const sourceLocation = context.actionContext?.sourceLocation as Record<string, unknown> | undefined
  return {
    sourceCard: context.sourceCard ?? CARD_ID,
    params: { types: ['minor'] },
    actionContext: {
      [SWAPPED]: true,
      ...(context.trueAction === false && { trueAction: false }),
      ...(minimum && { minimumResourcesPaid: { ...minimum } }),
      ...(exactCost && { exactCost: { ...exactCost } }),
      ...(sourceLocation && { sourceLocation: { ...sourceLocation } }),
      purchaseActionCardId: context.actionContext?.purchaseActionCardId ?? context.sourceCard ?? context.space.id,
    },
  }
}

const canPlayTwoMinors = (context: CardListenerContext) =>
  !context.actionContext?.checkedReplaceAction && isOpenPlay(context) && readImprovementTypes(context).includes('major')
  && context.player.minorHand.length >= 2
  && improvementAction.canBeExecutedByPlayer(context.state, context.player, { ...context, ...swappedPlay(context, true) })

const playMinor = (context: CardListenerContext, keepMinimum: boolean): ActionFlow => ({
  type: 'leaf', actionId: 'improvement', ...swappedPlay(context, keepMinimum),
})

const listeners: CardListenerRegistration[] = [
  {
    id: 'H096-traveling-salesman-major',
    cardIds: [CARD_ID],
    actions: ['improvement'],
    phases: ['computeChoiceCandidates'],
    handler: context => {
      if (context.actionContext?.[SWAPPED] === true || readImprovementTypes(context).includes('major')) return
      const allowed = readAllowedPurchases(context.params)
      const extraOptions = getAvailableMajorImprovementIds(context.state)
        .filter(value => !allowed || allowed.includes(value))
        .map(value => ({ value, labelKey: `improvements.${value}.name`, sourceCard: CARD_ID }))
      if (extraOptions.length > 0) return { extraOptions, sourceCard: CARD_ID }
    },
  },
  {
    id: 'H096-traveling-salesman-minors',
    cardIds: [CARD_ID],
    actions: ['improvement'],
    phases: ['computeReplace'],
    handler: context => {
      if (!canPlayTwoMinors(context)) return
      return { decline: true, alternativeFlow: { type: 'seq', children: [playMinor(context, true), playMinor(context, false)] }, sourceCard: CARD_ID }
    },
  },
  {
    id: 'H096-traveling-salesman-doable',
    cardIds: [CARD_ID],
    actions: ['improvement'],
    phases: ['isDoable'],
    handler: context => !context.doable && canPlayTwoMinors(context) ? { doable: true } : undefined,
  },
]

const cardImpl = { listeners } satisfies CardImpl

export const H096_TravelingSalesman = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Traveling Salesman",
    deck: "H",
    number: 96,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you play an Improvement, you can choose to build a Major instead of a Minor Improvement or play two Minor Improvements instead of a Major Improvement."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H096_TravelingSalesman_impl = H096_TravelingSalesman.impl
