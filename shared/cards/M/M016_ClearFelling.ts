import { defineMinorCard } from '../card-source'
import type { ActionFlow, FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import { computeAnimalZones, readAnimalCountsForZoneAssignment } from '../../domain/animal-zones'
import { sumAnimalCounts } from '../../domain/animal-holder-state'
import { farmyardSpaceStateForTile } from '../../domain/farmyard-space-states'
import type { CardImpl } from '../registry'
import { buildTerrainSelectionLeaf, getTerrainTiles } from '../../moor/terrain-flow'
import { hasVisibleTerrainWithoutCovered } from '../../moor/farm-terrain'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'M016_ClearFelling'

const compact = (children: Array<ActionFlow | undefined>): ActionFlow | undefined => {
  const flows = children.filter((flow): flow is ActionFlow => flow !== undefined)
  if (flows.length === 0) return
  return flows.length === 1 ? flows[0] : { type: 'seq', children: flows }
}

const sameTile = (a: FarmTilePosition, b: FarmTilePosition) => a.row === b.row && a.col === b.col

const clearFelling = (state: GameState, player: PlayerState): ActionFlow | undefined => {
  const animalTiles = computeAnimalZones(player, state)
    .filter((zone) => zone.farmPosition && sumAnimalCounts(readAnimalCountsForZoneAssignment(zone)) > 0)
    .map((zone) => zone.farmPosition!)
  const markerTiles = Object.values(player.cardStates ?? {}).flatMap((cardState) => {
    const markers = cardState?.extraData?.farmTerrainMarkers
    return Array.isArray(markers) ? markers as FarmTilePosition[] : []
  })
  const occupied = [...player.stableTiles, ...animalTiles, ...markerTiles]
  const selectableTiles = getTerrainTiles(player, 'forest').filter((tile) =>
    hasVisibleTerrainWithoutCovered(player, tile, 'forest')
    && !occupied.some((other) => sameTile(other, tile))
    && farmyardSpaceStateForTile(player, tile).length === 0)
  if (selectableTiles.length === 0) return
  return buildTerrainSelectionLeaf({
    sourceCard: CARD_ID,
    mode: 'replace-kind',
    fromKind: 'forest',
    toKind: 'moor',
    selectableTiles,
    minSelections: 0,
    maxSelections: Math.min(2, selectableTiles.length),
  })
}

const cardImpl = {
  prerequisiteCheck: (player) => getTerrainTiles(player, 'forest').length <= 3,
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => compact([
      gainLeaf(CARD_ID, { wood: 2 }),
      clearFelling(state, player),
    ]),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const M016_ClearFelling = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clear Felling",
    deck: "M",
    number: 16,
    category: "FARM_PLANNER",
    desc: [
        "You immediately get 2 <WOOD>. On each of up to 2 farmyard spaces containing nothing but exactly 1 <FOREST>, you can immediately turn that <FOREST> to the <MOOR> side."
    ],
    cost: {},
    prerequisite: "At Most 3 Forests",
    passing: true,
    implemented: true,
    requiresFarmersOfTheMoor: true,
  },
  impl: cardImpl,
})

export const M016_ClearFelling_impl = M016_ClearFelling.impl
