import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { isSpaceUseCollection } from '../helpers/partial-take'
import type { CardListenerContext } from '../card-listeners'
import { sumActionSpaceMovedToTriggerPlayerFromSpace, sumActionSpaceMovedToPlayer } from '../helpers/event-provenance'
import { payGainActionFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'H103_Pieceworker'

const offer = (ctx: CardListenerContext, partial: boolean) => {
  const keys = (['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable', 'fruit'] as const)
    .filter(key => partial
      ? sumActionSpaceMovedToPlayer(ctx.ownActionEvents ?? ctx.actionEvents, key, ctx.player.id) > 0
      : sumActionSpaceMovedToTriggerPlayerFromSpace(ctx, key) > 0)
  const choices = Array.from({ length: (1 << keys.length) - 1 }, (_, i) => keys.filter((_, j) => (i + 1) & (1 << j)))
    .flatMap(goods => {
      const food = goods.length + Number(goods.includes('vegetable'))
      if (food > ctx.player.resources.food) return []
      return [payGainActionFlow({ cardId: CARD_ID, cost: { food }, gain: Object.fromEntries(goods.map(key => [key, 1])),
        choiceLabelKey: 'ui.interactionResourceExchange' })]
    })
  if (!choices.length) return
  return { sourceCard: CARD_ID, flow: choices.length === 1 ? { ...choices[0]!, optional: true } : { type: 'xor' as const, optional: true, children: choices } }
}

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-extra', cardIds: [CARD_ID], actionSpaces: 'all', phases: ['after'],
    handler: ctx => offer(ctx, false),
  }, {
    id: CARD_ID + '-partial', cardIds: [CARD_ID], actions: ['collect'], phases: ['after'],
    handler: ctx => {
      if (isSpaceUseCollection(ctx.actionContext, true)) return
      return offer(ctx, true)
    },
  }],
} satisfies CardImpl

export const H103_Pieceworker = defineOccupationCard({
  meta: {
    id: "H103_Pieceworker",
    name: "Pieceworker",
    deck: "H",
    number: 103,
    category: "GOODS_PROVIDER",
    desc: ["Each time you get Building Resources or Crops from an action space, you can buy an additional Good of each obtained type for 1 <FOOD> each. <VEGETABLE> costs 2 <FOOD> instead."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H103_Pieceworker_impl = H103_Pieceworker.impl
