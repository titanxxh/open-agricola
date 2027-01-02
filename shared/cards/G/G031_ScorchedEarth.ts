import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readFenceActionPolicy } from '../../actions/effects/fencing'
import { positionKey } from '../../domain/farm'
import { newlyEnclosedPastures } from '../helpers/fence-events'
import { computeFencedRegions } from '../../domain/farmyard'

const CARD_ID = 'G031_ScorchedEarth'

const cardImpl = {
  prerequisiteCheck: (_, state) => !!state && state.round <= 3,
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['fence'], phases: ['computeCosts'], fenceCostVariesBy: 'pasture',
    handler: ({ player, params, actionContext }) => {
      const policy = readFenceActionPolicy(actionContext)
      if (policy.suppressTerrainRegions && policy.allowedNewRegionTiles) {
        const terrain = new Set((player.farmTerrain ?? []).map(positionKey))
        if (policy.allowedNewRegionTiles.every(tile => terrain.has(positionKey(tile)))) return
      }
      const edges = new Set(player.fenceSegments.map(s => s.edge))
      for (const list of [params?.newFenceEdges, params?.newPalisadeEdges]) {
        if (Array.isArray(list)) for (const edge of list) edges.add(edge)
      }
      const pastures = computeFencedRegions(edges, player).filter(region => region.fenced)
      const created = newlyEnclosedPastures(player, pastures).length
      if (created > 0) return { bonuses: [{ discount: { food: -2 * created }, sources: [CARD_ID] }] }
    },
  }],
} satisfies CardImpl

export const G031_ScorchedEarth = defineMinorCard({
  meta: {
    id: "G031_ScorchedEarth",
    name: "Scorched Earth",
    deck: "G",
    number: 31,
    category: "POINTS_PROVIDER",
    desc: ["Each time you build <FENCE>, you must pay 2 <FOOD> for each new Pasture that you create."],
    cost: {},
    vp: 4,
    prerequisite: "Play in Round 3 or before",
    implemented: true,
  },
  impl: cardImpl,
})

export const G031_ScorchedEarth_impl = G031_ScorchedEarth.impl
