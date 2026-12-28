import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G046_BeanHole'

const anytimeListener: CardListenerRegistration = {
  id: 'G046-bean-hole-anytime',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime'],
  handler: ({ player, state }) => {
    if (state.round >= 14 || player.resources.vegetable < 1) return
    return {
      flow: {
        type: 'seq',
        children: [
          payLeaf({ cardId: CARD_ID, cost: { vegetable: 1 } }),
          futureMeeplesNode({ cardId: CARD_ID, playerId: player.id, startRound: state.round + 1, count: 1, resources: { food: 5 } }),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = { listeners: [anytimeListener] } satisfies CardImpl

export const G046_BeanHole = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Bean Hole",
    deck: "G",
    number: 46,
    category: "FOOD_PROVIDER",
    desc: [
      "At any time:",
      "<VEGETABLE> <ARROW> 5 <FOOD>*",
      "*Place the <FOOD> on the next Round space. At the start of that Round, you get the <FOOD>.",
    ],
    cost: { stone: 1 },
    vp: 1,
    isCookery: true,
    implemented: true,
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G046_BeanHole_impl = G046_BeanHole.impl
