import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStoredResource } from '../helpers/card-storage'
import { sumActualPaidResource } from '../helpers/event-provenance'

const CARD_ID = 'F122_GoodFriend'

const cardImpl = {
  effect: {
    id: CARD_ID, onBuy: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'store-on-card', params: { wood: 3, clay: 2, stone: 2, reed: 1 } }),
  },
  listeners: [{
    id: CARD_ID + '-take', cardIds: [CARD_ID], scope: 'opponent', actions: ['pay'], phases: ['after'],
    handler: ctx => {
      const owner = ctx.ownerPlayer ?? ctx.player
      const keys = (['wood', 'clay', 'stone', 'reed'] as const).filter(key => getStoredResource(owner, CARD_ID, key) &&
        sumActualPaidResource(ctx.ownActionEvents ?? ctx.actionEvents, key, e => e.paymentFor === 'minor-improvement'))
      const choices = keys.map(key => ({
        type: 'leaf' as const, sourceCard: CARD_ID, actionId: 'take-from-card', targetPlayerId: owner.id,
        params: { [key]: 1 }, choiceLabelKey: 'resources.' + key,
      }))
      if (!choices.length) return
      return { sourceCard: CARD_ID, flow: choices.length === 1 ? { ...choices[0]!, optional: true } :
        { type: 'xor', optional: true, targetPlayerId: owner.id, children: choices } }
    },
  }],
} satisfies CardImpl

export const F122_GoodFriend = defineOccupationCard({
  meta: {
    id: "F122_GoodFriend",
    name: "Good Friend",
    deck: "F",
    number: 122,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 3 <WOOD>, 2 <CLAY>, 2 <STONE>, and 1 <REED> on this card. Each time another player spends Building Resources for a Minor Improvement, you can take 1 matching Good from this card."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay', 'stone', 'reed'] },
  impl: cardImpl,
})

export const F122_GoodFriend_impl = F122_GoodFriend.impl
