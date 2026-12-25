import { defineMinorCard } from '../card-source'
import type { GameState, PlayerState } from '../../contract/types'

const CARD_ID = 'F003_Hammer'

const recipients = (state: GameState, player: PlayerState) =>
  state.players.filter(other => other.id !== player.id && other.fenceSegments.some(f => f.type === 'fence'))

export const F003_Hammer = defineMinorCard({
  meta: {
    id: "F003_Hammer",
    name: "Hammer",
    deck: "F",
    number: 3,
    category: "FARM_PLANNER",
    desc: ["Immediately pay 1 <WOOD> to each other player that has built at least 1 <FENCE>. Afterward, you can take a __Build Fences__ action."],
    cost: {},
    passing: true,
    implemented: true,
  },
  impl: {
    prerequisiteCheck: (player, state) => !!state && player.resources.wood >= recipients(state, player).length,
    effect: {
      id: CARD_ID,
      onBuy: (state, player) => ({
        type: 'seq',
        children: [
          ...recipients(state, player).map(other => ({
            type: 'leaf' as const,
            actionId: 'gain',
            sourceCard: CARD_ID,
            params: { wood: 1, payerId: player.id, recipientPlayerId: other.id },
          })),
          { type: 'leaf', actionId: 'fence', sourceCard: CARD_ID, optional: true },
        ],
      }),
    },
  },
})
