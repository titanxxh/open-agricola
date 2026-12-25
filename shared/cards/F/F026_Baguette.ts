import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { createSyntheticActionSpace } from '../../domain/space'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { bakeBreadAction } from '../../actions/effects/bake-bread'
import { getCardDefinitionById } from '../helpers/card-type'
import { payGainFlow } from '../helpers/pay-gain-node'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'

const CARD_ID = 'F026_Baguette'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFeedingPhase: (state, player, ctx) => {
      if (![...player.minorPlayed, ...player.improvements].some(id => getCardDefinitionById(id)?.isBaking)) return
      if (!evaluateWithReservedResources(state, player, { wood: 1 }, (s, p) => isActionDoableInFlowContext({
        state: s, player: p, actionHooks: ctx?.actionHooks, sourceCard: CARD_ID, space: createSyntheticActionSpace(CARD_ID),
        actionId: bakeBreadAction.id, action: bakeBreadAction, resolveAction: getActionDefinition,
      }))) return
      return payGainFlow({
        cardId: CARD_ID, cost: { wood: 1 },
        followUp: [{ type: 'leaf', actionId: 'bake-bread', sourceCard: CARD_ID }],
      })
    },
  },
} satisfies CardImpl

export const F026_Baguette = defineMinorCard({
  meta: {
    id: "F026_Baguette",
    name: "Baguette",
    deck: "F",
    number: 26,
    category: "ACTIONS_BOOSTER",
    desc: ["At the start of the Feeding Phase of each Harvest, if you have a <BAKE>-Improvement, you can pay 1 <WOOD> to take a __Bake Bread__ action."],
    cost: {},
    implemented: true,
  },
  impl: cardImpl,
})

export const F026_Baguette_impl = F026_Baguette.impl
