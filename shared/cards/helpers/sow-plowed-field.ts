import { countTileWater } from '../../domain/canals'
import { positionKey } from '../../domain/farmyard-geometry'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { getActionFarmOperations } from './farmyard-events'

export const sowPlowedFieldListener = ({ id, cardId, minWater, applies = () => true }: {
  id: string
  cardId: string
  minWater: number
  applies?: (context: CardListenerContext) => boolean
}): CardListenerRegistration => ({
  id,
  cardIds: [cardId],
  phases: ['immediatelyAfter'],
  actions: ['plow'],
  mandatory: true,
  handler: context => {
    if (!applies(context)) return
    const watered = (getActionFarmOperations(context) ?? [])
      .flatMap(({ kind, positions }) => kind === 'plow' ? positions : [])
      .filter(tile => countTileWater(context.player, tile) >= minWater)
    if (watered.length === 0) return
    return {
      sourceCard: cardId,
      flow: {
        type: 'seq',
        children: [
          {
            type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
            params: { kind: 'set-extra-data', key: 'selectedPositions', value: watered.map(positionKey) },
          },
          {
            type: 'leaf', actionId: 'sow', sourceCard: cardId, optional: true,
            actionContext: {
              trueAction: false, allowedFields: 'fromSelectedFields', sourceCard: cardId,
              minSelections: 1, maxSelections: watered.length, autoResolveSingleSelection: true,
            },
          },
        ],
      },
    }
  },
})
