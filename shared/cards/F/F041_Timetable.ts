import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStoredResource } from '../helpers/card-storage'
import { cardCountsAs } from '../helpers/card-type'

const CARD_ID = 'F041_Timetable'

const materials = ['wood', 'clay', 'reed', 'stone'] as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { wood: 1, clay: 1, reed: 1, stone: 1 } }),
  },
  listeners: [{
    id: CARD_ID + '-provide', cardIds: [CARD_ID], actions: ['improvement'], phases: ['computeCosts'],
    handler: ({ player, cardId }) => {
      if (!cardId || !cardCountsAs(cardId, 'minor', player)) return
      return {
        paymentResourceProviders: materials.filter(key => getStoredResource(player, CARD_ID, key) > 0).map(resource => ({
          key: `${CARD_ID}:${resource}` as const,
          sourceCard: CARD_ID,
          available: getStoredResource(player, CARD_ID, resource),
          covers: [{ resource, costAmount: 1, paymentAmount: 1 }],
          consume: { type: 'cardCounter' as const, playerId: player.id, cardId: CARD_ID, resource },
        })),
      }
    },
  }],
} satisfies CardImpl

export const F041_Timetable = defineMinorCard({
  meta: {
    id: "F041_Timetable",
    name: "Timetable",
    deck: "F",
    number: 41,
    category: "GOODS_PROVIDER",
    desc: ["Place 1 Building Resource of each type from the general supply on this card. You can use these Building Resources to pay for Minor Improvements."],
    cost: {},
    prerequisite: "1 Major Improvement",
    implemented: true,
  },
  presentation: { counters: ['wood', 'clay', 'reed', 'stone'] },
  impl: cardImpl,
})

export const F041_Timetable_impl = F041_Timetable.impl
