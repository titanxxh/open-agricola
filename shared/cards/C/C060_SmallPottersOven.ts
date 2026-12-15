import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { isMajorImprovementPlayable } from '../../actions/helpers/improvement-helpers'
import { gainLeaf } from '../helpers/pay-gain-node'
import { returnCardToBoard } from '../helpers/return-card'
import { OVEN_IDS, returnableCopies, returnCopyChoices } from '../helpers/major-copies'
import type { CardImpl } from '../registry'
import { filterAvailableMajorImprovementIds } from '../major/supply'

const CARD_ID = 'C060_SmallPottersOven'
const getReturnableOvens = (player: CardListenerContext['player']) => returnableCopies(player, OVEN_IDS)

const getAvailableOvenChoices = ({ state, player, actionHooks }: CardListenerContext) =>
  filterAvailableMajorImprovementIds(state, OVEN_IDS)
    .filter(id => isMajorImprovementPlayable(state, player, id, CARD_ID, undefined, actionHooks))

const shouldSkipBeforeReachability = (context: CardListenerContext) =>
  context.actionContext?.skipBeforeTriggers === true

const beforeBakeListener: CardListenerRegistration = {
  id: 'C60-small-potters-oven-before-bake',
  cardIds: [CARD_ID],
  phases: ['before' as ActionHookPhase],
  actions: ['bake-bread'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (shouldSkipBeforeReachability(context)) return
    const allowedPurchases = getAvailableOvenChoices(context)
    if (allowedPurchases.length === 0) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'improvement',
        optional: true,
        promptKey: 'ui.interactionSmallPottersOvenBuild',
        sourceCard: CARD_ID,
        params: {
          allowedPurchases,
          trueAction: false,
        },
        actionContext: { trueAction: false },
      },
      sourceCard: CARD_ID,
    }
  },
}

const isDoableListener: CardListenerRegistration = {
  id: 'C60-small-potters-oven-isdoable-bake',
  cardIds: [CARD_ID],
  phases: ['isDoable' as ActionHookPhase],
  actions: ['bake-bread'],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.doable) return
    if (shouldSkipBeforeReachability(context)) return
    const allowedPurchases = getAvailableOvenChoices(context)
    if (allowedPurchases.length === 0) return
    return { doable: true }
  },
}

const cardImpl = {
  prerequisiteCheck: (player) => getReturnableOvens(player).length > 0,
  listeners: [beforeBakeListener, isDoableListener],
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const ovens = getReturnableOvens(player)
      if (ovens.length === 0) return
      if (ovens.length === 1) {
        returnCardToBoard(player, ovens[0]!, state)
        return gainLeaf(CARD_ID, { food: 5 })
      }
      return {
        type: 'seq',
        children: [
          {
            type: 'xor',
            promptKey: 'ui.interactionSmallPottersOvenReturn',
            children: returnCopyChoices(CARD_ID, ovens),
          },
          gainLeaf(CARD_ID, { food: 5 }),
        ],
      }
    },
  },
  reaches: OVEN_IDS,
} satisfies CardImpl

export const C060_SmallPottersOven = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Small Potter's Oven",
    deck: "C",
    number: 60,
    category: "FOOD_PROVIDER",
    desc: [
        "When you play this card, you immediately get 5 <FOOD>. Each time before you get a __Bake Bread__ action, you can build the __Clay Oven__ or __Stone Oven__ major improvement.",
      ],
    vp: 5,
    cost: { clay: 2 },
    prerequisite: "Return the Clay / Stone Oven",
    alsoCountsAs: ['major'],
  },
  impl: cardImpl,
})

export const C060_SmallPottersOven_impl = C060_SmallPottersOven.impl
