import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createEventQuery } from '../../events/query'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import { getStoredResource } from '../helpers/card-storage'

const CARD_ID = 'G030_CuredMeat'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_, p) => Math.min(4, getStoredResource(p, CARD_ID, 'food')),
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['exchange'], phases: ['after'],
    handler: ctx => {
      const amount = createEventQuery(ctx.ownActionEvents ?? ctx.actionEvents ?? []).filter('resource.exchanged')
        .reduce((n, e) => e.gainedTo.kind === 'player' && e.gainedTo.playerId === ctx.player.id
          ? n + Math.min(e.paid.boar ?? 0, e.gained.food ?? 0) : n, 0)
      const count = Math.min(amount, ctx.player.resources.food)
      if (!count) return
      const children = Array.from({ length: count }, (_, i) => payGainActionFlow({
        cardId: CARD_ID, cost: { food: i + 1 },
        followUp: [{ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: i + 1 } }],
      }))
      return { sourceCard: CARD_ID, flow: children.length === 1
        ? { ...children[0]!, optional: true } : { type: 'xor', children, optional: true } }
    },
  }],
} satisfies CardImpl

export const G030_CuredMeat = defineMinorCard({
  meta: {
    id: "G030_CuredMeat",
    name: "Cured Meat",
    deck: "G",
    number: 30,
    category: "POINTS_PROVIDER",
    desc: ["For each <PIG> that you turn into <FOOD>, you can place 1 <FOOD> on this card. During scoring, you get 1 <SCORE> for each <FOOD> on this card, to a maximum of 4 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const G030_CuredMeat_impl = G030_CuredMeat.impl
