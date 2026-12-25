import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H064_WaterMill'

const cardImpl = {
  effect: {
    id: CARD_ID,
    preHarvestGoodsWanted: ['grain'],
    onEndHarvestFieldPhase: (state, player) => {
      const seat = state.players.indexOf(player)
      const children = [...state.players.slice(seat), ...state.players.slice(0, seat)]
        .filter(user => user.resources.grain > 0)
        .map((user): ActionFlow => ({
          type: 'seq', optional: true, targetPlayerId: user.id,
          children: [
            { type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID, targetPlayerId: user.id,
              actionContext: { directTrade: { from: { grain: 1 }, to: { food: 3 }, sourceId: CARD_ID } } },
            ...(user.id === player.id ? [] : [{ type: 'leaf' as const, actionId: 'gain', sourceCard: CARD_ID, targetPlayerId: user.id,
              params: { food: 1, payerId: user.id, recipientPlayerId: player.id } }]),
          ],
        }))
      if (children.length) return { type: 'seq', children }
    },
  },
} satisfies CardImpl

export const H064_WaterMill = defineMinorCard({
  meta: {
    id: "H064_WaterMill",
    name: "Water Mill",
    deck: "H",
    number: 64,
    category: "FOOD_PROVIDER",
    desc: ["After the Field Phase of each Harvest, each player can use this card to turn exactly 1 <GRAIN> into 3 <FOOD>. Each player who does must give you 1 of the <FOOD>."],
    cost: { wood: 1, clay: 1, stone: 1, reed: 1 },
    vp: 3,
    prerequisite: "At most 3 Occupations",
    occupationPrerequisites: { max: 3 },
    implemented: true,
  },
  impl: cardImpl,
})
