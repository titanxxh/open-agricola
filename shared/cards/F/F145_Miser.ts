import { getPlayerActionSpaceConfig } from '../player-action-space'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { constructedRoomMaterial } from '../helpers/construct-cost'

const CARD_ID = 'F145_Miser'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-single', cardIds: [CARD_ID], actions: ['construct'], phases: ['computeReplace'],
    handler: ctx => {
      if (ctx.sourceCard && getPlayerActionSpaceConfig(ctx.space.id)?.cardId !== ctx.sourceCard) return
      if (ctx.actionContext?.checkedReplaceAction || !ctx.space.takenBy.some(w => w.playerId === ctx.player.id)) return
      return { sourceCard: CARD_ID, decline: true, alternativeFlow: {
        type: 'leaf', actionId: 'construct', sourceCard: CARD_ID, actionContext: { checkedReplaceAction: true, maxRooms: 1 },
      } }
    },
  }, {
    id: CARD_ID + '-discount', cardIds: [CARD_ID], actions: ['construct'], phases: ['computeCosts'],
    handler: ctx => {
      if (ctx.sourceCard !== CARD_ID) return
      const material = constructedRoomMaterial(ctx)
      if (!material) return
      return { bonuses: [{ optional: false, sources: [CARD_ID], discount: { [material]: 1, reed: 1 } }] }
    },
  }],
} satisfies CardImpl

export const F145_Miser = defineOccupationCard({
  meta: {
    id: "F145_Miser",
    name: "Miser",
    deck: "F",
    number: 145,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use an action space to build exactly 1 <WOOD>/<CLAY>/<STONE> Room, you can pay 1 <WOOD>/<CLAY>/<STONE> and 1 <REED> less."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F145_Miser_impl = F145_Miser.impl
