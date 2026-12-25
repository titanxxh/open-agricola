import { improvementAction, readAllowedPurchases, readImprovementTypes } from '../../actions/effects/improvement'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getPrintedImprovementResourceCost, improvementExactCost } from '../../actions/helpers/improvement-helpers'
import { getAvailableMajorImprovementIds } from '../major/supply'
import { evaluateWithGrantedResources } from '../helpers/reserved-resources'
import { isCardFlagged } from '../helpers/card-state'
import type { ActionFlow, PaymentResourceMap } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F140_Engineer'

const markAdvance = (flag: boolean): ActionFlow => ({
  type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag },
})

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-advance-stone-food',
      cardIds: [CARD_ID],
      actions: ['improvement'],
      phases: ['computeReplace'],
      handler: ctx => {
        if (ctx.actionContext?.checkedReplaceAction || ctx.actionContext?.skipBeforeTriggers) return
        const allowed = readAllowedPurchases(ctx.params)
        const stones = [...ctx.player.minorHand, ...getAvailableMajorImprovementIds(ctx.state)]
          .filter(id => (!allowed || allowed.includes(id)) && getPrintedImprovementResourceCost(id, 'stone') > 0)
        const canBuy = (id: string, food: number) => evaluateWithGrantedResources(ctx.state, ctx.player, { food },
          (state, player) => improvementAction.canBeExecutedByPlayer(state, player, {
            ...ctx, params: { ...ctx.params, allowedPurchases: [id] },
          }))
        const allowedPurchases = stones.filter(id => !canBuy(id, 1) && canBuy(id, 2))
        if (!allowedPurchases.length) return
        const minimum = ctx.actionContext?.minimumResourcesPaid as PaymentResourceMap | undefined
        const exactCost = improvementExactCost(ctx)
        return { sourceCard: CARD_ID, decline: true, alternativeFlow: {
          type: 'seq', children: [
            gainLeaf(CARD_ID, { food: 1 }), markAdvance(true),
            {
              type: 'leaf', actionId: 'improvement', sourceCard: ctx.sourceCard ?? CARD_ID,
              params: { types: readImprovementTypes(ctx), allowedPurchases },
              actionContext: {
                checkedReplaceAction: true, trueAction: ctx.trueAction,
                ...(minimum && { minimumResourcesPaid: { ...minimum } }),
                ...(exactCost && { exactCost: { ...exactCost } }),
                purchaseActionCardId: ctx.actionContext?.purchaseActionCardId ?? ctx.sourceCard ?? ctx.space.id,
              },
            },
          ],
        } }
      },
    },
    {
      id: CARD_ID + '-before-improvement',
      cardIds: [CARD_ID],
      actions: ['improvement'],
      phases: ['before'],
      mandatory: true, beforeAdmission: 'triggerOnly',
      handler: () => ({ flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }),
    },
    {
      id: CARD_ID + '-improvement-doable',
      cardIds: [CARD_ID],
      actions: ['improvement'],
      phases: ['isDoable'],
      handler: ctx => {
        if (ctx.doable || ctx.actionContext?.skipBeforeTriggers === true || ctx.choice) return
        if (evaluateWithGrantedResources(ctx.state, ctx.player, { food: 1 }, (state, player) =>
          improvementAction.canBeExecutedByPlayer(state, player, ctx))) return { doable: true }
      },
    },
    {
      id: CARD_ID + '-before-stone-payment',
      cardIds: [CARD_ID],
      actions: ['pay'],
      phases: ['before'],
      mandatory: true,
      handler: ({ actionContext, sourceCard, player }) => {
        if (actionContext?.improvementKind !== 'major' && actionContext?.improvementKind !== 'minor') return
        if (isCardFlagged(player, CARD_ID)) return { sourceCard: CARD_ID, flow: markAdvance(false) }
        if (!sourceCard || getPrintedImprovementResourceCost(sourceCard, 'stone') <= 0) return
        return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
      },
    },
  ],
} satisfies CardImpl

export const F140_Engineer = defineOccupationCard({
  meta: {
    id: "F140_Engineer",
    name: "Engineer",
    deck: "F",
    number: 140,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before each time you play an Improvement, you get 1 <FOOD>. If the Improvement has a printed <STONE> cost, you get 2 <FOOD> instead of 1."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F140_Engineer_impl = F140_Engineer.impl
