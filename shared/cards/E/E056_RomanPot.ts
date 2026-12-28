import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { getStoredResource } from '../helpers/card-storage'
import { readCardExtraData } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'E056_RomanPot'
const LEGACY_FOOD_KEY = 'foodCount'

const cardImpl = {
  effect: {
  id: CARD_ID,
  onBuy: () => ({ type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: 4 } }),
  onWorkStart: (state, player) => {
    const legacyFood = readCardExtraData<number>(player, CARD_ID, LEGACY_FOOD_KEY)
    const children: ActionFlow[] = legacyFood === undefined ? [] : [
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
        params: { kind: 'set-extra-data', key: LEGACY_FOOD_KEY, value: undefined } },
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-infobox', text: '' } },
      ...(legacyFood > 0 ? [{ type: 'leaf' as const, actionId: 'store-on-card', sourceCard: CARD_ID, params: { food: legacyFood } }] : []),
    ]
    const playerIndex = state.players.indexOf(player)
    const roundFirstPlayerId = state.roundFirstPlayerId
      ?? state.players.find((candidate) => candidate.startPlayer)?.id
    const firstPlayerIndex = state.players.findIndex((candidate) => candidate.id === roundFirstPlayerId)
    const isLast = playerIndex >= 0 && firstPlayerIndex >= 0
      && playerIndex === (firstPlayerIndex + state.players.length - 1) % state.players.length
    if (isLast && getStoredResource(player, CARD_ID, 'food') + Math.max(0, legacyFood ?? 0) > 0) {
      children.push({ type: 'leaf', actionId: 'take-from-card', sourceCard: CARD_ID, params: { food: 1 } })
    }
    if (children.length === 0) return
    return children.length === 1 ? children[0] : { type: 'seq', children }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E056_RomanPot = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Roman Pot',
    deck: 'E',
    number: 56,
    category: 'FOOD_PROVIDER',
    desc: ['Place 4 <FOOD> from the general supply on this card. At the start of each work phase, if you are the last player in turn order, move 1 <FOOD> from this card to your supply.'],
    cost: { clay: 1 },
    vp: 1,
  },
  presentation: { counters: ['food'] },
  impl: cardImpl,
})

export const E056_RomanPot_impl = E056_RomanPot.impl
