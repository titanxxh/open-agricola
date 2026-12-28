import { defineMinorCard } from '../card-source'
import { scheduleOffersNode } from '../../actions/effects/internal/schedule-offers'
import { getDueScheduledOffers, scheduledOffersRoundStartFlow } from '../../actions/effects/internal/scheduled-offers'
import type { CardImpl } from '../registry'

const CARD_ID = 'F084_ParForceHunting'

const cardImpl = {
  effect: {
    id: CARD_ID,
    stageEligibility: { onRoundStart: (state, player) => getDueScheduledOffers(state, player, CARD_ID).length > 0 },
    onBuy: state => {
      const rounds = [4, 7].map(offset => state.round + offset).filter(round => round <= 14)
      if (rounds.length === 0) return
      return scheduleOffersNode(CARD_ID, rounds.map(round => ({
        id: `${CARD_ID}-${round}`,
        kind: 'animal-purchase',
        dueRound: round,
        animal: 'boar',
        cost: { food: 1 },
        consumed: false,
      })))
    },
    onRoundStart: (state, player) => scheduledOffersRoundStartFlow(state, player, CARD_ID),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F084_ParForceHunting = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Par Force Hunting",
    deck: "F",
    number: 84,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Add 4 and 7 to the current Round and place 1 <PIG> on each corresponding Round space. At the start of these Rounds, you can buy the <PIG> for 1 <FOOD>."],
    cost: { wood: 2 },
    vp: 1,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F084_ParForceHunting_impl = F084_ParForceHunting.impl
