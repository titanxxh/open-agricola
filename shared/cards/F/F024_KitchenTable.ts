import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createSyntheticActionSpace } from '../../domain/space'
import { getActionDefinition } from '../../actions/index'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { bakeBreadAction } from '../../actions/effects/bake-bread'
import { getStoredResource } from '../helpers/card-storage'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import type { CardListenerContext } from '../card-listeners'

const CARD_ID = 'F024_KitchenTable'

const canDecline = ({ player, sourceCard, actionContext }: CardListenerContext) =>
  sourceCard !== CARD_ID && !actionContext?.checkedReplaceAction && player.resources.food > 0

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-decline', cardIds: [CARD_ID], actions: ['bake-bread'], phases: ['computeReplace'],
    handler: ctx => canDecline(ctx) ? {
      decline: true,
      sourceCard: CARD_ID,
      alternativeFlow: payGainActionFlow({
        cardId: CARD_ID, cost: { food: 1 },
        followUp: [{ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 1 } }],
      }),
    } : undefined,
  }, {
    id: CARD_ID + '-admit', cardIds: [CARD_ID], actions: ['bake-bread'], phases: ['isDoable'],
    handler: ctx => !ctx.doable && canDecline(ctx) ? { doable: true } : undefined,
  }, {
    id: CARD_ID + '-bake', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ state, player, actionHooks }) => {
      if (!getStoredResource(player, CARD_ID, 'food') || !isActionDoableInFlowContext({
        state, player, actionHooks, space: createSyntheticActionSpace(CARD_ID), sourceCard: CARD_ID,
        actionId: 'bake-bread', action: bakeBreadAction, resolveAction: getActionDefinition,
      })) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', children: [
        { type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { food: 1 } },
        { type: 'leaf', actionId: 'bake-bread', sourceCard: CARD_ID },
      ] } }
    },
  }],
} satisfies CardImpl

export const F024_KitchenTable = defineMinorCard({
  meta: {
    id: "F024_KitchenTable",
    name: "Kitchen Table",
    deck: "F",
    number: 24,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you decline a __Bake Bread__ action, you can move 1 <FOOD> from your supply to this card. At any time, return 1 such <FOOD> to your supply to take a __Bake Bread__ action."],
    cost: {},
    implemented: true,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})
