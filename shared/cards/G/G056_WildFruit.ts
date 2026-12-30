import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createEventQuery } from '../../events/query'
import { getStoredResource } from '../helpers/card-storage'
import { sumResourceMovedToPlayer } from '../helpers/event-provenance'
import type { CardListenerContext } from '../card-listeners'

const CARD_ID = 'G056_WildFruit'
const CROPS = ['grain', 'vegetable', 'fruit'] as const

const takeFood = (ctx: CardListenerContext) => {
  if (['harvest', 'field', 'feeding', 'breeding'].includes(ctx.state.roundPhase)) return
  const p = ctx.ownerPlayer ?? ctx.player
  const events = ctx.ownActionEvents ?? ctx.actionEvents ?? []
  const count = ctx.actionId === 'exchange' ? createEventQuery(events).filter('resource.exchanged')
    .reduce((n, e) => e.gainedTo.kind === 'player' && e.gainedTo.playerId === p.id
      ? CROPS.reduce((sum, crop) => sum + (e.gained[crop] ?? 0), n) : n, 0)
    : CROPS.reduce((sum, crop) => sum + sumResourceMovedToPlayer(events, crop, p.id), 0)
  const food = Math.min(count, getStoredResource(p, CARD_ID, 'food'))
  if (!food) return
  return { sourceCard: CARD_ID, flow: { type: 'leaf' as const, actionId: 'take-from-card', sourceCard: CARD_ID,
    targetPlayerId: p.id, params: { food } } }
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 3 } }),
  },
  listeners: [{
    id: CARD_ID + '-get', cardIds: [CARD_ID], events: ['resource.moved'], phases: ['after'], scope: 'any', mandatory: true,
    handler: takeFood,
  }, {
    id: CARD_ID + '-trade', cardIds: [CARD_ID], actions: ['exchange'], phases: ['after'], scope: 'any', mandatory: true,
    handler: takeFood,
  }],
} satisfies CardImpl

export const G056_WildFruit = defineMinorCard({
  meta: {
    id: "G056_WildFruit",
    name: "Wild Fruit",
    deck: "G",
    number: 56,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, immediately place 3 <FOOD> from the general supply on this card. Each time you get a Crop outside of Harvest, you also get 1 <FOOD> from this card."],
    cost: {},
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const G056_WildFruit_impl = G056_WildFruit.impl
