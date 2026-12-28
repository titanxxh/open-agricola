import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'G100_Photographer'

const bonusPoint = () => ({
  flow: { type: 'leaf' as const, actionId: 'bonus-vp', params: {}, sourceCard: CARD_ID },
  sourceCard: CARD_ID,
})

const familyGrowthListener: CardListenerRegistration = {
  id: 'G100-photographer-after-family-growth',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['family-growth'],
  requiresTrueAction: true,
  handler: bonusPoint,
}

const renovationListener: CardListenerRegistration = {
  id: 'G100-photographer-after-renovate',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['renovate-house'],
  handler: bonusPoint,
}

const cardImpl = {
  listeners: [familyGrowthListener, renovationListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G100_Photographer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Photographer",
    deck: "G",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["Each time you take a __Family Growth__ action or renovate your House, you also get 1 <SCORE> (not retroactively)."],
    cost: {},
    extraVp: true,
    players: "1+",
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const G100_Photographer_impl = G100_Photographer.impl
