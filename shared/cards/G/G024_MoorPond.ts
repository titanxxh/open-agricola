import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import { positionKey } from '../../domain/farm'

const CARD_ID = 'G024_MoorPond'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', sourceCard: CARD_ID, actionId: 'plow', optional: true, actionContext: { trueAction: false } }),
  },
  listeners: [{
    id: CARD_ID + '-field', cardIds: [CARD_ID], actions: ['plow'], phases: ['immediatelyAfter'], mandatory: true,
    handler: ctx => {
      if (ctx.sourceCard !== CARD_ID || !ctx.player.resources.grain && !ctx.player.resources.vegetable) return
      const tiles = getActionNewlyUsedTiles(ctx)
      if (tiles.length !== 1) return
      return {
        sourceCard: CARD_ID,
        flow: { type: 'seq', children: [
          { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'selectedPositions', value: tiles.map(positionKey) } },
          { type: 'leaf', actionId: 'sow', sourceCard: CARD_ID, optional: true, actionContext: {
            allowedFields: 'fromSelectedFields', sourceCard: CARD_ID, minSelections: 1, maxSelections: 1, autoResolveSingleSelection: true,
          } },
        ] },
      }
    },
  }],
} satisfies CardImpl

export const G024_MoorPond = defineMinorCard({
  meta: {
    id: "G024_MoorPond",
    name: "Moor Pond",
    deck: "G",
    number: 24,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, you can immediately plow 1 <FIELD> and immediately take a __Sow__ action for that <FIELD> only."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G024_MoorPond_impl = G024_MoorPond.impl
