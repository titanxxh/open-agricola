import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { cardCountsAs } from '../helpers/card-type'

const CARD_ID = 'G126_Contractor'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-replace', cardIds: [CARD_ID], actions: ['construct', 'renovate-house', 'improvement'], phases: ['computeCosts'],
    handler: ctx => {
      if (ctx.actionId === 'improvement' && (!ctx.cardId || !cardCountsAs(ctx.cardId, 'major', ctx.player))) return
      if (ctx.actionId === 'construct') {
        const max = Math.max(0, Math.min(ctx.player.resources.food, 15 - ctx.player.rooms))
        if (!max) return
        const choices = Array.from({ length: max }, (_, i) => i + 1).flatMap(n =>
          Array.from({ length: n + 1 }, (_, reed) => ({
            discount: { [ctx.player.houseType]: n - reed, reed, food: -n }, sources: [CARD_ID], conditions: { minNumRooms: n },
          })))
        return { bonuses: [{ optional: true, sources: [CARD_ID], choices }] }
      }
      return { trades: ['wood', 'clay', 'stone', 'reed'].map(key => ({
        from: { food: 1 }, to: { [key]: 1 }, max: 1, groupId: CARD_ID, groupMax: 1,
        scope: 'action' as const, sourceId: CARD_ID, source: CARD_ID,
      })) }
    },
  }],
} satisfies CardImpl

export const G126_Contractor = defineOccupationCard({
  meta: {
    id: "G126_Contractor",
    name: "Contractor",
    deck: "G",
    number: 126,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you build a Room, renovate your House, or build a Major Improvement, you can replace up to 1 Building Resource of your choice with 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G126_Contractor_impl = G126_Contractor.impl
