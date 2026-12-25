import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { ACTION_SPACE_ATTACHMENTS_KEY, getActionSpaceAttachments } from '../helpers/card-state'
import { ownerSpecialEffect } from '../helpers/action-space-tokens'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isImprovementPledged } from '../../domain/pledged-improvement'
import { createSyntheticActionSpace } from '../../domain/space'
import { getActionDefinition } from '../../actions/index'
import { isActionDoableInFlowContext } from '../../actions/flow'
import { plowAction } from '../../actions/effects/plow'

const CARD_ID = 'F079_ParkCemetery'

const spaceId = 'farmland'
const setStone = (owner: string, stone: number) => ownerSpecialEffect(CARD_ID, owner, {
  kind: 'set-extra-data', key: ACTION_SPACE_ATTACHMENTS_KEY, value: stone ? [{ spaceId, resources: { stone } }] : [],
})

const cardImpl = {
  effect: { id: CARD_ID, onBuy: (_, p) => setStone(p.id, 3) },
  listeners: [{
    id: CARD_ID + '-take', cardIds: [CARD_ID], actionSpaces: [spaceId], scope: 'any', phases: ['before'], beforeAdmission: 'triggerOnly',
    handler: ctx => {
      const owner = ctx.ownerPlayer ?? ctx.player
      const actor = ctx.triggerPlayer ?? ctx.player
      const n = getActionSpaceAttachments(owner, CARD_ID).find(a => a.spaceId === spaceId)?.resources.stone
      if (!n) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', optional: true, targetPlayerId: actor.id, children: [
        setStone(owner.id, n - 1), { ...gainLeaf(CARD_ID, { stone: 1 }), targetPlayerId: actor.id },
      ] } }
    },
  }, {
    id: CARD_ID + '-plow', cardIds: [CARD_ID], actions: ['anytime'], phases: ['anytime'],
    handler: ({ state, player, actionHooks }) => {
      const actionContext = { trueAction: false }
      if (getActionSpaceAttachments(player, CARD_ID).length || isImprovementPledged(player, CARD_ID)
        || !isActionDoableInFlowContext({
          state, player, actionHooks, space: createSyntheticActionSpace(CARD_ID), actionContext, sourceCard: CARD_ID,
          actionId: 'plow', action: plowAction, resolveAction: getActionDefinition,
        })) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', children: [
        { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'return-card-to-board', cardId: CARD_ID } },
        { type: 'leaf', sourceCard: CARD_ID, actionId: 'plow', actionContext },
      ] } }
    },
  }],
} satisfies CardImpl

export const F079_ParkCemetery = defineMinorCard({
  meta: {
    id: "F079_ParkCemetery",
    name: "Park Cemetery",
    deck: "F",
    number: 79,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 3 <STONE> from the general supply on the __Farmland__ action space. A player who uses the __Farmland__ action space can also take 1 such <STONE>. Once all are taken, you can discard this card to plow 1 <FIELD>."],
    cost: {},
    implemented: true,
  },
  presentation: { actionSpaceAttachments: true },
  impl: cardImpl,
})

export const F079_ParkCemetery_impl = F079_ParkCemetery.impl
