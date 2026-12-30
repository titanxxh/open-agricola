import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'H016_CarpentersBrace'

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-stone', cardIds: [CARD_ID], actionSpaces: 'all', phases: ['immediatelyAfter'],
      handler: ({ space }) => (space.gainPerRound.stone ?? 0) > 0
        ? { sourceCard: CARD_ID, flow: { type: 'leaf', sourceCard: CARD_ID, actionId: 'fence', optional: true } }
        : undefined,
    },
    {
      id: CARD_ID + '-trade', cardIds: [CARD_ID], actions: ['fence'], phases: ['computeCosts'], fenceCostVariesBy: 'nothing',
      handler: ({ sourceCard }) => {
        if (sourceCard !== CARD_ID) return
        return {
          trades: [2, 1].map(wood => ({
            from: { stone: 1 }, to: { wood }, max: wood === 1 ? 1 : 8, scope: 'action' as const, source: CARD_ID, sourceId: CARD_ID,
          })),
        }
      },
    },
  ],
} satisfies CardImpl

export const H016_CarpentersBrace = defineMinorCard({
  meta: {
    id: "H016_CarpentersBrace",
    name: "Carpenter's Brace",
    deck: "H",
    number: 16,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you use a <STONE> accumulation space, you can take a __Build Fences__ action during which you can pay any number of <STONE> to build up to 2 <FENCE> each."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const H016_CarpentersBrace_impl = H016_CarpentersBrace.impl
