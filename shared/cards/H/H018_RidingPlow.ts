import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getCardStack, pushToCardStack } from '../helpers/card-state'
import { pairedPlows, spendPlowUse } from '../helpers/paired-plow'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'

const CARD_ID = 'H018_RidingPlow'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_s, p) => { pushToCardStack(p, CARD_ID, ['field', 'field', 'field', 'field']) },
  },
  listeners: [
    {
      id: CARD_ID + '-use', cardIds: [CARD_ID], actionSpaces: ['farmland', 'cultivation'], phases: ['before'], mandatory: true,
      handler: ({ player, actionSpaceUse }) => {
        const n = getCardStack(player, CARD_ID).length
        if (!n || (player.cardStates[CARD_ID]?.counters?.uses ?? 0) >= 2) return
        return { sourceCard: CARD_ID, flow: pairedPlows(CARD_ID, n, actionSpaceUse?.useId) }
      },
    },
    spendPlowUse(CARD_ID, 'field'),
    {
      id: CARD_ID + '-count', cardIds: [CARD_ID], actions: ['plow'], phases: ['immediatelyAfter'], mandatory: true,
      handler: ctx => {
        if (ctx.sourceCard !== CARD_ID || ctx.actionContext?.plowPairIndex !== 1 || getActionNewlyUsedTiles(ctx).length !== 1) return
        return { sourceCard: CARD_ID, countCardUse: false,
          flow: { type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'increment-counter', key: 'uses', amount: 1 } } }
      },
    },
  ],
} satisfies CardImpl

export const H018_RidingPlow = defineMinorCard({
  meta: {
    id: "H018_RidingPlow",
    name: "Riding Plow",
    deck: "H",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Place 4 <FIELD> tiles on this card. Twice this game, when you use the __Farmland__ or __Cultivation__ action space, you can also plow up to 2 <FIELD> from this card."],
    cost: { wood: 4 },
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: true,
  },
  presentation: { stack: true, counters: ['uses'] },
  impl: cardImpl,
})

export const H018_RidingPlow_impl = H018_RidingPlow.impl
