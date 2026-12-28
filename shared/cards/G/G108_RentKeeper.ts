import { defineOccupationCard } from '../card-source'
import { isCardFlagged } from '../helpers/card-state'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'

const CARD_ID = 'G108_RentKeeper'

function plan(state: GameState, player: PlayerState): ActionFlow | undefined {
  if (state.round >= 14 || isCardFlagged(player, CARD_ID) || !state.players.some(x => x.houseType === 'stone')) return
  return {
    type: 'seq',
    children: [
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
      {
        ...futureMeeplesNode({
          cardId: CARD_ID,
          playerId: player.id,
          entries: Array.from({ length: 14 - state.round }, (_, i) => ({
            round: state.round + i + 1,
            resources: { food: 2 },
          })),
        }),
        sourceCard: CARD_ID,
      },
    ],
  }
}

export const G108_RentKeeper = defineOccupationCard({
  meta: {
    id: "G108_RentKeeper",
    name: "Rent Keeper",
    deck: "G",
    number: 108,
    category: "FOOD_PROVIDER",
    desc: ["Once any player (including you) lives in a Stone House, place 2 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
    placesFutureRoundGoods: true,
  },
  impl: {
    effect: { id: CARD_ID, onBuy: plan },
    listeners: [
      {
        id: CARD_ID,
        cardIds: [CARD_ID],
        actions: ['renovate-house'],
        scope: 'any',
        phases: ['after'],
        mandatory: true,
        handler: ({ state, ownerPlayer, player }) => {
          const flow = plan(state, ownerPlayer ?? player)
          if (flow) return { flow }
        },
      },
    ],
  },
})
