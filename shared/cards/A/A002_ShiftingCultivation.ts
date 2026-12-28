import { getPlowableTiles } from '../../actions/effects/plow'
import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'A002_ShiftingCultivation'
const PLOW_FOOD_PRICES = [0, 1, 2, 3]

const keepPlowFood: CardListenerRegistration = {
  id: 'A2-shifting-cultivation-keep-plow-food',
  cardIds: [CARD_ID],
  zones: ['hand'],
  actions: ['improvement'],
  phases: ['isDoable'],
  handler: ({ state, player, choice, actionHooks }) => {
    if (choice !== CARD_ID) return
    const food = PLOW_FOOD_PRICES.find((price) => canStartGrantedAction({ cardId: CARD_ID, actionId: 'plow' }, state,
      { ...player, resources: { ...player.resources, food: price } }, actionHooks))
    if (food === undefined) return { doable: false }
    if (food > 0) return { reserveResources: { food } }
  },
}

const cardImpl = {
  prerequisiteCheck: (player) => getPlowableTiles(player).length > 0,
  listeners: [keepPlowFood],
  effect: {
  id: CARD_ID,
  onBuy: () => ({
    type: 'leaf' as const,
    actionId: 'plow',
    sourceCard: CARD_ID,
  }),
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A002_ShiftingCultivation = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Shifting Cultivation',
    deck: 'A',
    number: 2,
    category: 'FARM_PLANNER',
    desc: ['Immediately plow 1 <FIELD>.'],
    cost: { food: 2 },
    passing: true,
  },
  impl: cardImpl,
})

export const A002_ShiftingCultivation_impl = A002_ShiftingCultivation.impl
