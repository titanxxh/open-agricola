import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardDefinitionById } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G047_CrystalBall'

const listener: CardListenerRegistration = {
  id: CARD_ID + '-card-placed',
  cardIds: [CARD_ID],
  actions: ['improvement', 'occupation'],
  phases: ['after'],
  scope: 'any',
  mandatory: true,
  handler: ({ ownActionEvents, actionEvents }) => {
    const food = createEventQuery(ownActionEvents ?? actionEvents ?? [])
      .filter('card.played')
      .filter(event => getCardDefinitionById(event.cardId)?.placesFutureRoundGoods === true)
      .length
    if (food === 0) return
    return { flow: gainLeaf(CARD_ID, { food }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G047_CrystalBall = defineMinorCard({
  meta: {
    id: "G047_CrystalBall",
    name: "Crystal Ball",
    deck: "G",
    number: 47,
    category: "FOOD_PROVIDER",
    desc: ["Each time any player (including you) places a card in front of them that places Goods on future Round spaces, you get 1 <FOOD>."],
    altCosts: [{ stone: 1 }, { clay: 1 }],
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G047_CrystalBall_impl = G047_CrystalBall.impl
