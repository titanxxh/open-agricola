import { defineOccupationCard } from '../card-source'
import { familySize } from '../../domain/player'
import type { CardListenerRegistration } from '../card-listeners'
import { goodsForState } from '../helpers/goods'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G159_NurseMaid'
const listener: CardListenerRegistration = {
  id: 'G159-nurse-maid-after-opponent-family-growth',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['family-growth'],
  scope: 'opponent',
  handler: context => {
    const { state } = context
    const lead = familySize(context.triggerPlayer ?? context.player) - familySize(context.ownerPlayer ?? context.player)
    if (lead < 1) return
    return {
      flow: lead === 1
        ? gainLeaf(CARD_ID, { food: 1 })
        : { type: 'xor', children: goodsForState(state).map(good => gainLeaf(CARD_ID, { [good]: 1 })) },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G159_NurseMaid = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Nurse Maid",
    deck: "G",
    number: 159,
    category: "FOOD_PROVIDER",
    desc: ["Each time another player has exactly 1 Person/at least 2 People more than you after they grow their Family, you get 1 <FOOD>/1 Good of your choice."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const G159_NurseMaid_impl = G159_NurseMaid.impl
