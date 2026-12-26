import { defineOccupationCard } from '../card-source'
import type { CardListenerContext } from '../card-listeners'
import { getActionRoomConstructions } from '../helpers/construction-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'F149_TowerBuilder'
const BUILD_ROOMS_SPACES = new Set(['farm-expansion', 'house-building-56'])

const builtOnActionSpace = ({ actionContext, space }: CardListenerContext) =>
  (actionContext?.sourceLocation as { kind?: unknown } | undefined)?.kind === 'actionSpace' || BUILD_ROOMS_SPACES.has(space.id)

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-extra', cardIds: [CARD_ID], actions: ['construct'], phases: ['after'],
    handler: ctx => {
      const [built] = getActionRoomConstructions(ctx, ctx.player.id)
      if (built?.before.roomTiles.length !== 2 || ctx.sourceCard === CARD_ID || !builtOnActionSpace(ctx)) return
      if (ctx.state.players.some(player => player.id !== ctx.player.id && player.rooms === 2)) return
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'leaf', actionId: 'construct', sourceCard: CARD_ID, optional: true,
          actionContext: { maxRooms: 1, exactCost: {}, trueAction: false },
        },
      }
    },
  }],
} satisfies CardImpl

export const F149_TowerBuilder = defineOccupationCard({
  meta: {
    id: "F149_TowerBuilder",
    name: "Tower Builder",
    deck: "F",
    number: 149,
    category: "FARM_PLANNER",
    desc: ["If you are the only player to have only 2 Rooms in your House and you add at least 1 Room to your House on an action space, you can build 1 additional Room at no cost."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})
