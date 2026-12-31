import { createSyntheticActionSpace } from '../../domain/space'
import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAdjacentBoardActionSpaceIds } from '../helpers/round-action-topology'
import { isCardFlagged, readCardExtraData } from '../helpers/card-state'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { nextUserCollects } from '../helpers/next-user-goods'
import type { CardListenerContext } from '../card-listeners'
import type { ActionFlow } from '../../contract/types'
import { getActionDefinition } from '../../actions/index'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { plowAction } from '../../actions/effects/plow'
import { returnToSpaceLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F019_GroundPickaxePlow'

const offer = (ctx: CardListenerContext, first?: string): ActionFlow | undefined => {
  const { state, player, space, actionHooks } = ctx
  const actionContext = { trueAction: false, plowPairSource: CARD_ID, plowPairIndex: first ? 2 : 1 }
  if (!evaluateWithReservedResources(state, player, { wood: 1 }, (s, p) => isActionDoableInFlowContext({
    state: s, player: p, space: createSyntheticActionSpace(CARD_ID), actionHooks, actionContext, sourceCard: CARD_ID,
    actionId: 'plow', action: plowAction, resolveAction: getActionDefinition,
  }))) return
  const neighbors = getAdjacentBoardActionSpaceIds(state, space.id)
  const children = state.actionSpaces.filter(a => neighbors.includes(a.id) && a.id !== first).map((a): ActionFlow => ({
    type: 'seq', choiceLabelKey: a.nameKey, children: [
      returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: a.id, cost: { wood: 1 } }),
      ...(first ? [] : [
        { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
        { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'first', value: a.id } },
      ] satisfies ActionFlow[]),
      { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext },
    ],
  }))
  if (children.length) return children.length === 1 ? { ...children[0]!, optional: true } : { type: 'xor', children, optional: true }
}

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-first', cardIds: [CARD_ID], actionSpaces: ['farmland', 'cultivation'], phases: ['after'],
    handler: ctx => {
      if (isCardFlagged(ctx.player, CARD_ID)) return
      const flow = offer(ctx)
      if (flow) return { sourceCard: CARD_ID, flow }
    },
  }, {
    id: CARD_ID + '-second', cardIds: [CARD_ID], actions: ['plow'], phases: ['after'],
    handler: ctx => {
      if (ctx.sourceCard !== CARD_ID || ctx.actionContext?.plowPairIndex !== 1) return
      const first = readCardExtraData<string>(ctx.player, CARD_ID, 'first')
      const flow = first && offer(ctx, first)
      if (flow) return { sourceCard: CARD_ID, flow }
    },
  }, nextUserCollects(CARD_ID, 'wood')],
} satisfies CardImpl

export const F019_GroundPickaxePlow = defineMinorCard({
  meta: {
    id: "F019_GroundPickaxePlow",
    name: "Ground Pickaxe Plow",
    deck: "F",
    number: 19,
    category: "FARM_PLANNER",
    desc: ["Once this game, when you use the __Farmland__ or __Cultivation__ action space, you can place 1 <WOOD> from your supply on 1 or 2 adjacent action spaces to plow 1 or 2 additional <FIELD>, respectively."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const F019_GroundPickaxePlow_impl = F019_GroundPickaxePlow.impl
