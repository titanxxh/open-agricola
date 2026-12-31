import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { familyGrowthAction } from '../../actions/effects/family-growth'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'H085_VillageBeauty'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-grow', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ctx => {
      const cost = { food: 3 }
      const actionContext = ctx.state.roundPhase === 'work' ? { holdNewbornOnCard: CARD_ID } : {}
      if (!evaluateWithReservedResources(ctx.state, ctx.player, cost, (state, player) => isActionDoableInFlowContext({
        state, player, actionHooks: ctx.actionHooks, space: ctx.space, actionContext, sourceCard: CARD_ID,
        actionId: familyGrowthAction.id, action: familyGrowthAction, resolveAction: getActionDefinition,
      }))) return
      return {
        sourceCard: CARD_ID,
        flow: payGainActionFlow({
          cardId: CARD_ID, cost,
          followUp: [{ type: 'leaf', actionId: 'family-growth', sourceCard: CARD_ID, actionContext }],
        }),
      }
    },
  }],
} satisfies CardImpl

export const H085_VillageBeauty = defineOccupationCard({
  meta: {
    id: "H085_VillageBeauty",
    name: "Village Beauty",
    deck: "H",
    number: 85,
    category: "FARM_PLANNER",
    desc: ["At any time, you can pay 3 <FOOD> to take a __Family Growth with Room Only__ action, without placing a Person. (If you do, the new Person is still considered a Newborn.)"],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { heldWorker: true },
  impl: cardImpl,
})

export const H085_VillageBeauty_impl = H085_VillageBeauty.impl
