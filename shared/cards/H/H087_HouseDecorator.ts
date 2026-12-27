import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { constructedRoomMaterial } from '../helpers/construct-cost'
import { sourcedMandatoryBonusChoices } from '../helpers/renovation-cost'

const CARD_ID = 'H087_HouseDecorator'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-room', cardIds: [CARD_ID], actions: ['renovate-house'], phases: ['immediatelyAfter'],
    handler: () => ({ sourceCard: CARD_ID, flow: {
      type: 'leaf', actionId: 'construct', sourceCard: CARD_ID, optional: true, actionContext: { maxRooms: 1, trueAction: false },
    } }),
  }, {
    id: CARD_ID + '-discount', cardIds: [CARD_ID], actions: ['construct'], phases: ['computeCosts'],
    handler: ctx => {
      if (ctx.sourceCard !== CARD_ID) return
      const key = constructedRoomMaterial(ctx)
      if (!key) return
      return { bonuses: [sourcedMandatoryBonusChoices(CARD_ID, [0, 1, 2, 3].map(reed => ({ reed, [key]: 3 - reed })))] }
    },
  }],
} satisfies CardImpl

export const H087_HouseDecorator = defineOccupationCard({
  meta: {
    id: "H087_HouseDecorator",
    name: "House Decorator",
    deck: "H",
    number: 87,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you renovate, you can add exactly one Room to your House, paying 3 Building Resources of your choice less."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H087_HouseDecorator_impl = H087_HouseDecorator.impl
