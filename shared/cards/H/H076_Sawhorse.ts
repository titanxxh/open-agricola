import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardImpl } from '../registry'
import { getActionStableConstructions } from '../helpers/construction-events'
import { isCardFlagged, readCardExtraData } from '../helpers/card-state'
import { readFenceActionPolicy } from '../../actions/effects/fencing'
import { defaultFenceWoodCosts } from '../../domain/farmyard'
import { getFenceCount } from '../../domain/fence-segments'
import type { PlayerState } from '../../contract/types'

const CARD_ID = 'H076_Sawhorse'
const FENCES_PLACED_KEY = 'fencesPlaced'

const fencesPlaced = (player: PlayerState, added = 0): number =>
  Math.max((readCardExtraData<number>(player, CARD_ID, FENCES_PLACED_KEY) ?? 0) + added, getFenceCount(player))

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-fences', cardIds: [CARD_ID], actions: ['fence'], phases: ['computeCosts'], fenceCostVariesBy: 'count',
    handler: ({ player, params, actionContext }) => {
      const edges = params?.newFenceEdges
      if (!Array.isArray(edges) || !edges.length) return
      const before = fencesPlaced(player)
      const free = [3, 6, 9, 12, 15].filter(n => before < n && n <= before + edges.length).length
      const price = readFenceActionPolicy(actionContext).costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence
      if (free && price) return { bonuses: [{ sources: [CARD_ID], discount: { wood: free * price }, capDiscountAtCost: true }] }
    },
  }, {
    id: CARD_ID + '-placed', cardIds: [CARD_ID], zones: ['hand', 'played'], events: ['farm.fenceBuilt'], phases: ['after'], mandatory: true,
    handler: ({ player, ownActionEvents, actionEvents }) => {
      const added = createEventQuery(ownActionEvents ?? actionEvents ?? []).filter('farm.fenceBuilt', event => event.actorPlayerId === player.id)
        .reduce((sum, event) => sum + (event.newFenceEdges?.length ?? 0), 0)
      if (!added) return
      return { sourceCard: CARD_ID, countCardUse: false, flow: {
        type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect',
        params: { kind: 'set-extra-data', key: FENCES_PLACED_KEY, value: fencesPlaced(player, added), silent: true },
      } }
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
