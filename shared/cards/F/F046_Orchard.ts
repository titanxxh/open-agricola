import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { getFarmyardFields, getLogicalFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'F046_Orchard'

const cardImpl = {
  prerequisiteCheck: player => getLogicalFields(player).some(field => field.stacks.length > 0),
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const planted = getFarmyardFields(player).filter(field => field.stacks.length > 0).length
      const count = Math.min(planted, 14 - state.round)
      if (count <= 0) return
      return futureMeeplesNode({
        cardId: CARD_ID,
        playerId: player.id,
        startRound: state.round + 1,
        count,
        resources: { food: 1 },
      })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F046_Orchard = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Orchard",
    deck: "F",
    number: 46,
    category: "FOOD_PROVIDER",
    desc: ["Place 1 <FOOD> on each of the next Round spaces, up to the number of planted <FIELD> in your Farmyard. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "1 planted Field",
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const F046_Orchard_impl = F046_Orchard.impl
