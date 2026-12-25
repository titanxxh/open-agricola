import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStoredResource } from '../helpers/card-storage'
import { getAccumulationCollection } from '../helpers/event-provenance'

const CARD_ID = 'G132_MeticulousMen'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 8 } }),
    computeBonusScore: (_s, p) => getStoredResource(p, CARD_ID, 'food') ? 0 : 2,
  },
  listeners: [{
    id: CARD_ID + '-pair', cardIds: [CARD_ID], actionSpaces: 'all', phases: ['after'], mandatory: true,
    handler: ctx => {
      if (!ctx.actionSpaceUse?.personUse || !getStoredResource(ctx.player, CARD_ID, 'food')) return
      const collection = getAccumulationCollection(ctx)
      if (!collection || collection.space.id !== ctx.space.id || Object.values(collection.resources).reduce((n, v) => n + v, 0) !== 2) return
      return { sourceCard: CARD_ID, flow: { type: 'leaf', sourceCard: CARD_ID, actionId: 'take-from-card', params: { food: 1 } } }
    },
  }],
} satisfies CardImpl

export const G132_MeticulousMen = defineOccupationCard({
  meta: {
    id: "G132_MeticulousMen",
    name: "Meticulous Men",
    deck: "G",
    number: 132,
    category: "POINTS_PROVIDER",
    desc: ["Place 8 <FOOD> on this card, of which you get one each time you take exactly 2 accumulated Goods with a Person. During scoring, you get 2 <SCORE> if this card is empty."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const G132_MeticulousMen_impl = G132_MeticulousMen.impl
