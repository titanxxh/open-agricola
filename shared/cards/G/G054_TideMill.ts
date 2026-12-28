import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardListenerRegistration } from '../card-listeners'
import { readCardExtraData } from '../helpers/card-state'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G054_TideMill'
const listener: CardListenerRegistration = {
  id: 'G054-tide-mill-place-food',
  cardIds: [CARD_ID],
  phases: ['anytime'],
  actions: ['anytime'],
  handler: ({ state, player }) => {
    if (state.round >= 14 || player.resources.grain < 1) return
    if (readCardExtraData(player, CARD_ID, 'usedRound') === state.round) return
    return {
      flow: {
        type: 'seq',
        children: [
          payLeaf({ cardId: CARD_ID, cost: { grain: 1 } }),
          futureMeeplesNode({
            cardId: CARD_ID,
            playerId: player.id,
            startRound: state.round + 1,
            count: 1,
            resources: { food: 3 },
          }),
          {
            type: 'leaf',
            actionId: 'special-effect',
            sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'usedRound', value: state.round },
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G054_TideMill = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Tide Mill",
    deck: "G",
    number: 54,
    category: "FOOD_PROVIDER",
    desc: ["Once per Round, you can pay 1 <GRAIN> to place 3 <FOOD> on the next Round space. At the start of that Round, you get the <FOOD>."],
    cost: { clay: 3 },
    vp: 2,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G054_TideMill_impl = G054_TideMill.impl
