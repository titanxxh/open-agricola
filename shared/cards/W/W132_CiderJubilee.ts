import { defineMinorCard } from '../card-source'
import { getAssignedAnimalsByType } from '../../domain/animals'
import { countOccupations } from '../helpers/card-type'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'W132_CiderJubilee'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: (state, player, context) => {
      if (state.round !== 12 || countOccupations(player) < 3) return
      const animals = getAssignedAnimalsByType(player, state)
      if (animals.sheep === 0 || animals.boar === 0 || animals.cattle === 0) return
      const growth = { actionId: 'family-growth', actionContext: { skipRoomCheck: true } }
      if (!canStartGrantedAction({ cardId: CARD_ID, ...growth }, state, player, context?.actionHooks)) return
      return { type: 'leaf', ...growth, sourceCard: CARD_ID, optional: true }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W132_CiderJubilee = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Cider Jubilee",
    deck: "W",
    number: 132,
    category: "ACTIONS_BOOSTER",
    desc: ["At the start of Round 12, if you have 3 Occupations in front of you and <SHEEP>, <PIG>, and <CATTLE> on your Farm, you can take a __Family Growth Even without Room__ action."],
    cost: { cider: 2 },
    prerequisite: "Play in Round 11 or before",
    maxRound: 11,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W132_CiderJubilee_impl = W132_CiderJubilee.impl
