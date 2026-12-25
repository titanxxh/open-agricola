import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardImpl } from '../registry'
import { getActionStableConstructions } from '../helpers/construction-events'
import { isCardFlagged } from '../helpers/card-state'
import { readFenceActionPolicy } from '../../actions/effects/fencing'
import { defaultFenceWoodCosts } from '../../domain/farmyard'

const CARD_ID = 'H076_Sawhorse'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-fences', cardIds: [CARD_ID], actions: ['fence'], phases: ['computeCosts'], monotoneFenceCost: true,
    handler: ({ player, params, state, transactionEvents, actionContext }) => {
      const edges = params?.newFenceEdges
      if (!Array.isArray(edges) || !edges.length) return
      let before = 0
      for (const e of createEventQuery([...state.events, ...transactionEvents]).filter('farm.fenceBuilt')) {
        if (e.actorPlayerId === player.id) before += e.newFenceEdges?.length ?? 0
      }
      const free = [3, 6, 9, 12, 15].filter(n => before < n && n <= before + edges.length).length
      const price = readFenceActionPolicy(actionContext).costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence
      if (free && price) return { bonuses: [{ sources: [CARD_ID], discount: { wood: free * price }, capDiscountAtCost: true }] }
    },
  }, {
    id: CARD_ID + '-stable', cardIds: [CARD_ID], actions: ['stables'], phases: ['computeCosts'],
    handler: ({ player, params }) => {
      const price = (params?.stableUnitCost as { wood?: number } | undefined)?.wood
      if (isCardFlagged(player, CARD_ID) || !price) return
      return { trades: [{
        from: {}, to: { wood: price }, scope: 'unit', max: 1, groupId: CARD_ID,
        groupMin: 1, groupMax: 1, sourceId: CARD_ID,
      }] }
    },
  }, {
    id: CARD_ID + '-used', cardIds: [CARD_ID], actions: ['stables'], phases: ['immediatelyAfter'], mandatory: true,
    handler: ctx => {
      if (isCardFlagged(ctx.player, CARD_ID) || !getActionStableConstructions(ctx, ctx.player.id).length) return
      return { sourceCard: CARD_ID, flow: {
        type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', params: { kind: 'set-flag', flag: true },
      } }
    },
  }],
} satisfies CardImpl

export const H076_Sawhorse = defineMinorCard({
  meta: {
    id: "H076_Sawhorse",
    name: "Sawhorse",
    deck: "H",
    number: 76,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["The next <STABLE> that you build and the 3rd, 6th, 9th, 12th, and 15th <FENCE> that you place in your Farmyard do not cost you <WOOD>."],
    cost: { wood: 2 },
    implemented: true,
  },
  impl: cardImpl,
})

export const H076_Sawhorse_impl = H076_Sawhorse.impl
