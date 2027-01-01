import { defineMinorCard } from '../card-source'
import { parseImprovementChoice } from '../../actions/helpers/improvement-helpers'
import type { CardListenerRegistration } from '../card-listeners'
import { getCardPrimaryType } from '../helpers/card-type'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W095_BuildersRation'

const listener: CardListenerRegistration = {
  id: 'W095-builders-ration-after-major',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actions: ['improvement'],
  handler: ({ choice = '', player }) => getCardPrimaryType(parseImprovementChoice(choice).id, player) === 'major'
    ? { flow: gainLeaf(CARD_ID, { cider: 1 }), sourceCard: CARD_ID }
    : undefined,
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W095_BuildersRation = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Builder's Ration",
    deck: "W",
    number: 95,
    category: "GOODS_PROVIDER",
    desc: ["Immediately after each time you build a Major Improvement, you get 1 <CIDER>."],
    cost: { reed: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W095_BuildersRation_impl = W095_BuildersRation.impl
