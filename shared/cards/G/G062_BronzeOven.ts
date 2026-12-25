import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { getActionDefinition } from '../../actions/index'
import { createSyntheticActionSpace } from '../../domain/space'
import { bakeBreadAction } from '../../actions/effects/bake-bread'

const CARD_ID = 'G062_BronzeOven'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'bake-bread', sourceCard: CARD_ID, optional: true }),
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['bake-bread'], phases: ['after'], mandatory: true,
    handler: ({ state, player, actionHooks }) => {
      const children = state.players.filter(other => other.id !== player.id && isActionDoableInFlowContext({
        state, player: other, actionHooks, sourceCard: CARD_ID, space: createSyntheticActionSpace(CARD_ID),
        actionId: bakeBreadAction.id, action: bakeBreadAction, resolveAction: getActionDefinition,
      })).map(other => ({
        type: 'leaf' as const, actionId: 'bake-bread', targetPlayerId: other.id, optional: true, sourceCard: CARD_ID,
      }))
      if (children.length) return { sourceCard: CARD_ID, flow: children.length === 1 ? children[0]! : { type: 'seq', children } }
    },
  }],
} satisfies CardImpl

export const G062_BronzeOven = defineMinorCard({
  meta: {
    id: "G062_BronzeOven",
    name: "Bronze Oven",
    deck: "G",
    number: 62,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW-1X> 6 <FOOD>",
      "When you play this Improvement, you can immediately take a __Bake Bread__ action. Each time you bake (including right now), all players can bake too.",
    ],
    cost: { clay: 2, stone: 2 },
    vp: 2,
    isBaking: true,
    ovenIdentity: true,
    exchanges: [{ from: { grain: 1 }, to: { food: 6 }, max: 1, triggers: ['bake-bread'] }],
    implemented: true,
  },
  impl: cardImpl,
})

export const G062_BronzeOven_impl = G062_BronzeOven.impl
