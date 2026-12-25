import { defineOccupationCard } from '../card-source'
import { getPlacedAnimalsByType } from '../../domain/animal-zones'
import type { CardImpl } from '../registry'

const CARD_ID = 'G092_Khnum'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const { sheep } = getPlacedAnimalsByType(player, state)
      if (sheep < 4) return
      return {
        type: 'leaf',
        actionId: 'family-growth',
        optional: true,
        sourceCard: CARD_ID,
        ...(sheep >= 8 ? { actionContext: { skipRoomCheck: true } } : {}),
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G092_Khnum = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Khnum",
    deck: "G",
    number: 92,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, if you have 4+/8+ <SHEEP> on your Farm, you can immediately take a __Family Growth__ action with/without room."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G092_Khnum_impl = G092_Khnum.impl
