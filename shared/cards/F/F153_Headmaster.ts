import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F153_Headmaster'
const opponentListener: CardListenerRegistration = {
  id: 'F153-headmaster-after-opponent-occupation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['occupation'],
  scope: 'opponent',
  mandatory: true,
  handler: () => ({
    flow: { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 1 } },
    sourceCard: CARD_ID,
  }),
}

const costListener: CardListenerRegistration = {
  id: 'F153-headmaster-occupation-cost',
  cardIds: [CARD_ID],
  phases: ['computeCosts'],
  actions: ['occupation'],
  handler: ({ player }) => {
    const available = getStoredResource(player, CARD_ID, 'food')
    if (available === 0) return
    return {
      paymentResourceProviders: [{
        key: `${CARD_ID}:food`,
        sourceCard: CARD_ID,
        available,
        covers: [{ resource: 'food', costAmount: 1, paymentAmount: 1 }],
        consume: { type: 'cardCounter', playerId: player.id, cardId: CARD_ID, resource: 'food' },
      }],
    }
  },
}

const cardImpl = {
  listeners: [opponentListener, costListener],
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => Math.floor(getStoredResource(player, CARD_ID, 'food') / 4),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F153_Headmaster = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Headmaster",
    deck: "F",
    number: 153,
    category: "POINTS_PROVIDER",
    desc: ["Each time another player plays an Occupation, place 1 <FOOD> here. You can use that <FOOD> to pay Occupation costs. During scoring, you get 1 <SCORE> for every 4 <FOOD> here."],
    cost: {},
    extraVp: true,
    players: "4+",
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const F153_Headmaster_impl = F153_Headmaster.impl
