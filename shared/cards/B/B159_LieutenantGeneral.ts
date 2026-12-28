import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'
import { getFarmyardFields } from '../helpers/card-field'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import { positionKey } from '../../domain/farmyard-geometry'

const CARD_ID = 'B159_LieutenantGeneral'

const isNextTo = (a: { row: number; col: number }, b: { row: number; col: number }) =>
  Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1

const countFieldsPlacedNextToFields = (context: CardListenerContext): number => {
  const plower = context.triggerPlayer ?? context.player
  const fieldKeys = new Set(getFarmyardFields(plower).map(positionKey))
  const placed = getActionNewlyUsedTiles(context, 'host')
    .filter(tile => tile.playerId === plower.id && fieldKeys.has(positionKey(tile)))
  const placedKeys = new Set(placed.map(positionKey))
  const existing = getFarmyardFields(plower)
    .filter(field => !placedKeys.has(positionKey(field)))
    .map(field => ({ row: field.row, col: field.col }))
  let count = 0
  for (const tile of placed) {
    if (existing.some(field => isNextTo(field, tile))) count += 1
    existing.push({ row: tile.row, col: tile.col })
  }
  return count
}

const listener: CardListenerRegistration = {
  id: 'B159-lieutenant-general-opponent-plow',
  cardIds: [CARD_ID],
  actions: ['plow'],
  phases: ['after' as ActionHookPhase],
  scope: 'opponent',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const count = countFieldsPlacedNextToFields(context)
    if (count === 0) return
    const reward = context.state.round === 14 ? { grain: count } : { food: count }
    return { flow: gainLeaf(CARD_ID, reward), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B159_LieutenantGeneral = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Lieutenant General',
    deck: 'B',
    number: 159,
    category: 'FOOD_PROVIDER',
    desc: [
        'For each <FIELD> tile that another player places next to an existing <FIELD> tile, you get 1 <FOOD> from the general supply. In round 14, you get 1 <GRAIN> instead.',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const B159_LieutenantGeneral_impl = B159_LieutenantGeneral.impl
