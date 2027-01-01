import { defineMinorCard } from '../card-source'
import { countTileWater } from '../../domain/canals'
import { positionKey } from '../../domain/farmyard-geometry'
import type { CardListenerRegistration } from '../card-listeners'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'W107_SpringAwakening'

const listener: CardListenerRegistration = {
  id: 'W107-spring-awakening-sow-plowed-field',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actions: ['plow'],
  mandatory: true,
  handler: context => {
    if (context.sourceCard !== CARD_ID) return
    const watered = (getActionFarmOperations(context) ?? [])
      .flatMap(({ kind, positions }) => kind === 'plow' ? positions : [])
      .filter(tile => countTileWater(context.player, tile) > 0)
    if (watered.length === 0) return
    return {
      sourceCard: CARD_ID,
      flow: {
        type: 'seq',
        children: [
          {
            type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID,
            params: { kind: 'set-extra-data', key: 'selectedPositions', value: watered.map(positionKey) },
          },
          {
            type: 'leaf', actionId: 'sow', sourceCard: CARD_ID, optional: true,
            actionContext: {
              trueAction: false, allowedFields: 'fromSelectedFields', sourceCard: CARD_ID,
              minSelections: 1, maxSelections: 1, autoResolveSingleSelection: true,
            },
          },
        ],
      },
    }
  },
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, optional: true, actionContext: { trueAction: false } }),
  },
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W107_SpringAwakening = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Spring Awakening",
    deck: "W",
    number: 107,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow 1 <FIELD>. If it has access to water, you can also immediately sow in it."],
    cost: { cider: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W107_SpringAwakening_impl = W107_SpringAwakening.impl
