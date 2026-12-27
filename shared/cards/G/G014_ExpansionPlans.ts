import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { queueFutureMeeplesFlow } from '../../actions/effects/internal/future-meeples'
import { scheduledStoneRoomListener } from '../helpers/scheduled-room'

const CARD_ID = 'G014_ExpansionPlans'

const cardImpl = {
  listeners: [scheduledStoneRoomListener(CARD_ID)],
  prerequisiteCheck: player => player.houseType === 'stone' && player.rooms === 2,
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => state.round + 4 > 14 ? undefined : queueFutureMeeplesFlow(state, {
      cardId: CARD_ID,
      playerId: player.id,
      entries: [{ round: state.round + 4, roomType: 'stone' }],
    }),
  },
} satisfies CardImpl

export const G014_ExpansionPlans = defineMinorCard({
  meta: {
    id: "G014_ExpansionPlans",
    name: "Expansion Plans",
    deck: "G",
    number: 14,
    category: "FARM_PLANNER",
    desc: ["Add 4 to the current Round and place 1 <STONE> Room on the corresponding Round space. At the start of that Round, you can add that Room to your House at no cost."],
    cost: {},
    prerequisite: "Exactly 2 <STONE> Rooms",
    implemented: true,
  },
  impl: cardImpl,
})
