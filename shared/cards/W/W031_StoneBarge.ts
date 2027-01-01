import { defineMinorCard } from '../card-source'
import { countPastureWater } from '../../domain/canals'
import type { CardListenerRegistration } from '../card-listeners'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'W031_StoneBarge'

const RENOVATION = { actionId: 'renovate-house', params: { selectedOption: 'stone' } }

const affordableRenovation: CardListenerRegistration = {
  id: 'W031-stone-barge-affordable-renovation',
  cardIds: [CARD_ID],
  zones: ['hand'],
  phases: ['isDoable'],
  actions: ['improvement'],
  handler: ({ state, player, choice, actionHooks }) =>
    choice === CARD_ID && !canStartGrantedAction({ cardId: CARD_ID, ...RENOVATION }, state, player, actionHooks)
      ? { doable: false } : undefined,
}

const cardImpl = {
  prerequisiteCheck: player => player.houseType === 'wood' && countPastureWater(player, player.roomTiles) >= 2,
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', ...RENOVATION, sourceCard: CARD_ID }),
  },
  listeners: [affordableRenovation],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W031_StoneBarge = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Stone Barge",
    deck: "W",
    number: 31,
    category: "FARM_PLANNER",
    desc: ["Immediately renovate your House directly to <STONE>. (You must pay the renovation cost.)"],
    cost: {},
    prerequisite: "Wooden House next to 2+ Canals",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W031_StoneBarge_impl = W031_StoneBarge.impl
