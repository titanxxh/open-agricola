import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { createSyntheticActionSpace } from '../../domain/space'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { improvementAction } from '../../actions/effects/improvement'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { payLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F096_Wintercrafter'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFeedingPhase: (state, player, ctx) => {
      const choices: ActionFlow[] = []
      const purchase = (kind: 'major' | 'minor') => ({
        type: 'leaf' as const, actionId: 'improvement', sourceCard: CARD_ID, params: { types: [kind] }, actionContext: { trueAction: false },
      })
      const major = purchase('major')
      const minor = purchase('minor')
      const context = {
        actionHooks: ctx?.actionHooks, space: createSyntheticActionSpace(CARD_ID),
        action: improvementAction, resolveAction: getActionDefinition,
      }
      if (isActionDoableInFlowContext({ ...context, ...minor, state, player })) choices.push(minor)
      if (evaluateWithReservedResources(state, player, { food: 2 }, (s, p) =>
        isActionDoableInFlowContext({ ...context, ...major, state: s, player: p }))) {
        choices.push({ type: 'seq', children: [payLeaf({ cardId: CARD_ID, cost: { food: 2 } }), major] })
      }
      if (choices.length) return choices.length === 1 ? { ...choices[0]!, optional: true }
        : { type: 'xor', optional: true, children: choices }
    },
  },
} satisfies CardImpl

export const F096_Wintercrafter = defineOccupationCard({
  meta: {
    id: "F096_Wintercrafter",
    name: "Wintercrafter",
    deck: "F",
    number: 96,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately before the Feeding Phase of each Harvest, you can play a Minor Improvement or pay 2 <FOOD> to build a Major Improvement. Either way, you must pay its cost."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F096_Wintercrafter_impl = F096_Wintercrafter.impl
