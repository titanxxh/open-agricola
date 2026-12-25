import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'G058_RiverMill'

const cardImpl = {
  effect: {
    id: CARD_ID,
    preHarvestGoodsWanted: ['grain'],
    onStartHarvestFeedingPhase: (state, player) => {
      const seat = state.players.indexOf(player)
      const children = [...state.players.slice(seat), ...state.players.slice(0, seat)]
        .filter(user => user.resources.grain > 0)
        .map((user): ActionFlow => ({
          type: 'seq', optional: true, targetPlayerId: user.id,
          children: [
            { type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID, targetPlayerId: user.id,
              actionContext: { directTrade: { from: { grain: 1 }, to: { food: 4 }, sourceId: CARD_ID } } },
            { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, targetPlayerId: player.id,
              params: { kind: 'increment-counter', key: 'grain', amount: 1 } },
          ],
        }))
      if (children.length) return { type: 'seq', children }
    },
    computeBonusScore: (_, player) => Math.floor((player.cardStates[CARD_ID]?.counters?.grain ?? 0) / 2),
  },
} satisfies CardImpl

export const G058_RiverMill = defineMinorCard({
  meta: {
    id: "G058_RiverMill",
    name: "River Mill",
    deck: "G",
    number: 58,
    category: "FOOD_PROVIDER",
    desc: ["Each Harvest, each player can use this card to turn exactly 1 <GRAIN> into 4 <FOOD>, placing the <GRAIN> here. During scoring, you get 1 <SCORE> for every 2 <GRAIN> on this card."],
    cost: { wood: 1, clay: 2, reed: 1, stone: 2 },
    vp: 2,
    extraVp: true,
    implemented: true,
  },
  presentation: { counters: ['grain'] },
  impl: cardImpl,
})
