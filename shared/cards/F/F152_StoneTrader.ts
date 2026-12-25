import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { improvementAction } from '../../actions/effects/improvement'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAvailableMajorImprovementIds } from '../major/supply'
import { getPrintedImprovementResourceCost } from '../../actions/helpers/improvement-helpers'
import { hasActionSpaceAcquisition } from '../helpers/event-provenance'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'F152_StoneTrader'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-buy', cardIds: [CARD_ID], actions: ['collect', 'gain'], phases: ['immediatelyAfter'],
    handler: ctx => {
      if (!hasActionSpaceAcquisition(ctx, ['stone'])) return
      const major = getAvailableMajorImprovementIds(ctx.state)
      const allowedPurchases = [...major, ...ctx.player.minorHand].filter(key => getPrintedImprovementResourceCost(key, 'stone') > 0)
      const purchase = {
        type: 'leaf' as const, sourceCard: CARD_ID, actionId: 'improvement',
        params: { types: ['major', 'minor'], allowedPurchases }, actionContext: { trueAction: false },
      }
      const cost = { food: 1 }
      if (!allowedPurchases.length || !evaluateWithReservedResources(ctx.state, ctx.player, cost, (state, player) =>
        isActionDoableInFlowContext({
          ...purchase, state, player, actionHooks: ctx.actionHooks, space: ctx.space,
          action: improvementAction, resolveAction: getActionDefinition,
        }))) return
      return { sourceCard: CARD_ID, flow: payGainFlow({ cardId: CARD_ID, cost, followUp: [purchase] }) }
    },
  }],
} satisfies CardImpl

export const F152_StoneTrader = defineOccupationCard({
  meta: {
    id: "F152_StoneTrader",
    name: "Stone Trader",
    deck: "F",
    number: 152,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately after each time you get <STONE> from an action space, you can pay 1 <FOOD> to play an Improvement with a printed <STONE> cost by paying its cost."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F152_StoneTrader_impl = F152_StoneTrader.impl
