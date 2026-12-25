import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { constructedRoomMaterial } from '../helpers/construct-cost'

const CARD_ID = 'G087_PastureLover'

const cardImpl = {
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['construct'], phases: ['computeCosts'],
    handler: ctx => {
      const count = ctx.player.pastures.length
      if (constructedRoomMaterial(ctx) !== 'wood' || count < 2) return
      const discount = count >= 5 ? 4 : count >= 3 ? 3 : 2
      const choices = Array.from({ length: 15 - ctx.player.rooms }, (_, i) => i + 1).flatMap(rooms =>
        Array.from({ length: rooms * discount + 1 }, (_, reed) => ({
          discount: { wood: rooms * discount - reed, reed }, conditions: { minNumRooms: rooms },
        })))
      return { bonuses: [{ choices, optional: true, capDiscountAtCost: true, sources: [CARD_ID] }] }
    },
  }],
} satisfies CardImpl

export const G087_PastureLover = defineOccupationCard({
  meta: {
    id: "G087_PastureLover",
    name: "Pasture Lover",
    deck: "G",
    number: 87,
    category: "FARM_PLANNER",
    desc: ["Each time you build a <WOOD> Room, if you have 2/3/5 Pastures, you can pay 2/3/4 Building Resources of your choice less."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G087_PastureLover_impl = G087_PastureLover.impl
