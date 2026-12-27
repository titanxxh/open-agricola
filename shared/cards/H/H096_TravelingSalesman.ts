import { defineOccupationCard } from '../card-source'
import type { ActionFlow, PaymentResourceMap } from '../../contract/types'
import { improvementAction, readImprovementTypes } from '../../actions/effects/improvement'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { getAvailableMajorImprovementIds } from '../major/supply'
import type { CardImpl } from '../registry'

const CARD_ID = 'H096_TravelingSalesman'

const SWAPPED = 'travelingSalesmanSwapped'

const isOpenPlay = (context: CardListenerContext) =>
  context.actionContext?.[SWAPPED] !== true && !Array.isArray(context.params?.allowedPurchases)

const firstMinorContext = ({ actionContext }: CardListenerContext) => {
  const minimum = actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined
  return { [SWAPPED]: true, ...(minimum && { minimumResourcesPaid: { ...minimum } }) }
}

const canPlayTwoMinors = (context: CardListenerContext) =>
  !context.actionContext?.checkedReplaceAction && isOpenPlay(context) && readImprovementTypes(context).includes('major')
  && context.player.minorHand.length >= 2 && improvementAction.canBeExecutedByPlayer(context.state, context.player, {
    ...context, params: { types: ['minor'] }, actionContext: firstMinorContext(context),
  })

const playMinor = (actionContext: Record<string, unknown>): ActionFlow => ({
  type: 'leaf', actionId: 'improvement', sourceCard: CARD_ID, params: { types: ['minor'] }, actionContext,
})

const listeners: CardListenerRegistration[] = [
  {
    id: 'H096-traveling-salesman-major',
    cardIds: [CARD_ID],
    actions: ['improvement'],
    phases: ['computeChoiceCandidates'],
    handler: context => {
      if (!isOpenPlay(context) || readImprovementTypes(context).includes('major')) return
      const extraOptions = getAvailableMajorImprovementIds(context.state)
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
      return { decline: true, alternativeFlow: { type: 'seq', children: [playMinor(firstMinorContext(context)), playMinor({ [SWAPPED]: true })] }, sourceCard: CARD_ID }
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
