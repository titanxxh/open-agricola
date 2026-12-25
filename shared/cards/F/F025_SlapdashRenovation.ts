import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'F025_SlapdashRenovation'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-recall', cardIds: [CARD_ID], actionSpaces: ['house-redevelopment', 'farm-redevelopment'], phases: ['immediatelyAfter'],
    handler: ctx => {
      const workerId = ctx.actionSpaceUse?.personUse?.workerId
      if (!workerId || !ctx.space.takenBy.some(ref => ref.workerId === workerId && ref.playerId === ctx.player.id)) return
      return { sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'recall-placed-worker', optional: true,
        sourceCard: CARD_ID, params: { workerId, noOpIfMissing: true } } }
    },
  }],
} satisfies CardImpl

export const F025_SlapdashRenovation = defineMinorCard({
  meta: {
    id: "F025_SlapdashRenovation",
    name: "Slapdash Renovation",
    deck: "F",
    number: 25,
    category: "ACTIONS_BOOSTER",
    desc: ["Immediately after each time you use the __House Redevelopment__ or __Farm Redevelopment__ action space, you can return the Person from that action space to your House."],
    cost: { clay: 1, stone: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const F025_SlapdashRenovation_impl = F025_SlapdashRenovation.impl
