import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { ACTION_SPACE_ATTACHMENTS_KEY, getActionSpaceAttachments } from '../helpers/card-state'
import { ownerSpecialEffect } from '../helpers/action-space-tokens'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G070_FallenLeaves'

const spaceId = 'grain-seeds'
const setReeds = (owner: string, reed: number) => ownerSpecialEffect(CARD_ID, owner, {
  kind: 'set-extra-data', key: ACTION_SPACE_ATTACHMENTS_KEY, value: reed ? [{ spaceId, resources: { reed } }] : [],
})

const cardImpl = {
  effect: { id: CARD_ID, onBuy: (_s, p) => setReeds(p.id, 2) },
  listeners: [{
    id: CARD_ID + '-take', cardIds: [CARD_ID], actionSpaces: [spaceId], scope: 'any', phases: ['before'],
    handler: ctx => {
      const owner = ctx.ownerPlayer ?? ctx.player
      const actor = ctx.triggerPlayer ?? ctx.player
      const n = getActionSpaceAttachments(owner, CARD_ID).find(a => a.spaceId === spaceId)?.resources.reed
      if (!n) return
      return { sourceCard: CARD_ID, flow: { type: 'seq', optional: true, targetPlayerId: actor.id, children: [
        setReeds(owner.id, n - 1), { ...gainLeaf(CARD_ID, { reed: 1 }), targetPlayerId: actor.id },
        ...(n === 1 ? [{ ...gainLeaf(CARD_ID, { vegetable: 1 }), targetPlayerId: owner.id }] : []),
      ] } }
    },
  }],
} satisfies CardImpl

export const G070_FallenLeaves = defineMinorCard({
  meta: {
    id: "G070_FallenLeaves",
    name: "Fallen Leaves",
    deck: "G",
    number: 70,
    category: "CROP_PROVIDER",
    desc: ["Place 2 <REED> from the general supply on the __Grain Seeds__ action space. Any player who uses it can also take 1 such <REED>. Once there is no <REED> left, you get 1 <VEGETABLE>."],
    cost: {},
    implemented: true,
  },
  presentation: { actionSpaceAttachments: true },
  impl: cardImpl,
})

export const G070_FallenLeaves_impl = G070_FallenLeaves.impl
