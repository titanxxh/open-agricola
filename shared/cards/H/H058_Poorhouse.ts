import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState } from '../../contract/types'
import { registerAdHocAction } from '../../actions/helpers/ad-hoc-action-registry'
import { rollAndCacheCardPick } from '../helpers/card-random'

const CARD_ID = 'H058_Poorhouse'
const AWARD = 'card_H058_Poorhouse_award'
const poorestSeats = (state: GameState) => {
  const least = Math.min(...state.players.map(player => player.resources.food))
  return state.players.flatMap((player, seat) => player.resources.food === least ? [seat] : [])
}

registerAdHocAction({
  id: AWARD,
  nameKey: `cards.${CARD_ID}.name`,
  descriptionKey: `cards.${CARD_ID}.name`,
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, player, reportProtectedObservation }) => {
    const seats = poorestSeats(state)
    const own = state.players.indexOf(player)
    const seat = seats.includes(own) ? own : seats.length === 1 ? seats[0]!
      : rollAndCacheCardPick(state, player, CARD_ID, `round-${state.round}`, seats, reportProtectedObservation)
    return { type: 'flow', flow: { type: 'leaf', actionId: 'gain', sourceCard: CARD_ID, params: { food: 1, recipientPlayerId: state.players[seat]!.id } } }
  },
})

const cardImpl = {
  effect: { id: CARD_ID, onRoundStart: () => ({ type: 'leaf', actionId: AWARD, sourceCard: CARD_ID }) },
} satisfies CardImpl

export const H058_Poorhouse = defineMinorCard({
  meta: {
    id: "H058_Poorhouse",
    name: "Poorhouse",
    deck: "H",
    number: 58,
    category: "FOOD_PROVIDER",
    desc: ["At the start of each Round, randomly choose 1 player among the players with the least <FOOD> to get 1 <FOOD>. If you are among those players, then you get the <FOOD>."],
    cost: { wood: 1, clay: 1 },
    vp: 2,
    prerequisite: "At most 1 Occupation",
    occupationPrerequisites: { max: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
