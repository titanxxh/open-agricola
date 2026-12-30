import type { FarmTilePosition, PlayerState } from '../contract/types'
import { getEdgeVertices } from './farmyard'
import { getFarmyardTilePositions, positionKey } from './farmyard-geometry'
import { computeFencedRegions, getEnclosingEdges, regionKey } from './farmyard-regions'

export type PastureLayout = { kind: string; newPastures: number; edges: string[] }
export type PastureLayoutFilter = (layout: { kind: string; newPastures: number; edgeCount: number }) => boolean

const NOT_POSSIBLE = 255
const WEIGHT_BASE = 64

const isNextTo = (tile: FarmTilePosition, other: FarmTilePosition): boolean =>
  Math.abs(other.row - tile.row) + Math.abs(other.col - tile.col) === 1

const lowestTile = (set: number): number => 31 - Math.clz32(set & -set)

const tilesIn = (set: number): number[] => {
  const tiles: number[] = []
  for (let rest = set; rest !== 0; rest &= rest - 1) tiles.push(lowestTile(rest))
  return tiles
}

const growSets = (starts: readonly number[], neighbors: readonly number[], firstTile = 0, alwaysReached = 0): Set<number> => {
  const sets = new Set(starts)
  for (const set of sets) {
    for (let tile = firstTile; tile < neighbors.length; tile += 1) {
      if (!(set >> tile & 1) && (neighbors[tile]! & set || alwaysReached >> tile & 1)) sets.add(set | 1 << tile)
    }
  }
  return sets
}

export const createPastureLayouts = (
  player: PlayerState,
  isOpen: (tile: FarmTilePosition) => boolean,
  kindOf: (edge: string) => string,
  mustTouchFences = true,
) => {
  const existing = new Set((player.fenceSegments ?? []).map(({ edge }) => edge))
  const closedRegions = (edges: string[]): FarmTilePosition[][] =>
    computeFencedRegions(new Set([...existing, ...edges]), player).filter(({ fenced }) => fenced).map((region) => region.tiles)
  const isIn = (region: readonly FarmTilePosition[], { row, col }: FarmTilePosition): boolean =>
    region.some((tile) => tile.row === row && tile.col === col)
  const closedBefore = closedRegions([])
  const notDivisible = closedBefore.filter((region) => !region.every(isOpen)).flat()
  const tiles = getFarmyardTilePositions(player).filter((tile) => isOpen(tile) && !isIn(notDivisible, tile))
  const setOf = (matches: (tile: FarmTilePosition, index: number) => boolean): number =>
    tiles.reduce((set, tile, index) => matches(tile, index) ? set | 1 << index : set, 0)
  const fencedCorners = new Set([...existing].flatMap(getEdgeVertices).map(positionKey))
  const mustTouch = mustTouchFences && existing.size > 0
  const touchesFence = (edge: string): boolean => getEdgeVertices(edge).some((corner) => fencedCorners.has(positionKey(corner)))
  const adjacent = tiles.map((tile) => setOf((other) => isNextTo(tile, other)))
  const besideNotDivisible = setOf((tile) => notDivisible.some((other) => isNextTo(tile, other)))
  const pastures = closedBefore.map((region) => setOf((tile) => isIn(region, tile))).filter((pasture) => pasture !== 0)
  const allPastures = pastures.reduce((all, pasture) => all | pasture, 0)

  const newSides = tiles.map((tile) => getEnclosingEdges([tile], player).filter((edge) => !existing.has(edge)))
  const startTiles = newSides.flatMap((edges, tile) => !mustTouch || edges.some(touchesFence) ? 1 << tile : [])
  const allSides = newSides.flat()
  const dividers = allSides.filter((edge, index) => allSides.indexOf(edge) !== index)
  const kinds = [...new Set([...dividers, ...allSides].map(kindOf))]
  const sides = newSides.map((edges, tile) => edges.map((edge) => ({
    edge,
    behind: setOf((_, other) => other !== tile && newSides[other]!.includes(edge)),
    weight: WEIGHT_BASE ** kinds.indexOf(kindOf(edge)),
  })))
  const open = sides.map((list) => list.reduce((set, { behind }) => set | behind, 0))
  const openAtFence = sides.map((list) => list.reduce((set, { edge, behind }) => touchesFence(edge) ? set | behind : set, 0))
  const outline = (set: number) => tilesIn(set).flatMap((tile) => sides[tile]!.filter(({ behind }) => !(behind & set)))
  const outlineEdges = (set: number): string[] => outline(set).map(({ edge }) => edge).sort()
  const weigh = (around: ReturnType<typeof outline>): number => around.reduce((sum, { weight }) => sum + weight, 0)

  const closedKeys = new Set(closedBefore.map(regionKey))
  const closesOnly = (area: number): boolean => {
    const own = new Set(tilesIn(area).map((tile) => positionKey(tiles[tile]!)))
    return closedRegions(outlineEdges(area)).every((region) => region.every((tile) => own.has(positionKey(tile))) || closedKeys.has(regionKey(region)))
  }

  function* withOneNewPasture(isWanted: PastureLayoutFilter): Generator<PastureLayout> {
    const connected = growSets(startTiles, open)
    for (const set of connected) {
      const divided = pastures.find((pasture) => pasture & set)
      const rest = divided === undefined ? undefined : divided ^ set
      if (rest !== undefined && (rest < set || !connected.has(rest))) continue
      const around = outline(set)
      const kind = `1|${weigh(around)}`
      if (!isWanted({ kind, newPastures: 1, edgeCount: around.length }) || rest === undefined && !closesOnly(set)) continue
      yield { kind, newPastures: 1, edges: outlineEdges(set) }
    }
  }

  function* withSeveralNewPastures(maxDividers: number, isWanted: PastureLayoutFilter): Generator<PastureLayout> {
    const size = 1 << tiles.length
    const countSides = (neighbors: readonly number[]): Uint8Array => {
      const count = new Uint8Array(size)
      for (let set = 1; set < size; set += 1) count[set] = count[set & set - 1]! + tilesIn(neighbors[lowestTile(set)]! & set).length
      return count
    }
    const sidesIn = countSides(open)
    const sidesAtFenceIn = countSides(openAtFence)
    const between = (sideCount: Uint8Array, pasture: number, others: number): number =>
      sideCount[pasture | others]! - sideCount[pasture]! - sideCount[others]!

    const width = Math.min(maxDividers, sidesIn[size - 1]!) + 1
    const states = width * 2
    const fewestPastures = new Uint8Array(size * states).fill(NOT_POSSIBLE)
    const firstPasture = new Int32Array(size * states)
    fewestPastures[0] = 0
    for (let first = tiles.length - 1; first >= 0; first -= 1) {
      for (const pasture of growSets([1 << first], open, first + 1)) {
        const later = size - (2 << first) & ~pasture
        for (let others = later; ; others = others - 1 & later) {
          const dividers = between(sidesIn, pasture, others)
          const keep = between(sidesAtFenceIn, pasture, others) > 0 ? ~1 : ~0
          const last = Math.min(width - 1, dividers + sidesIn[others]!) * 2 + 1
          for (let state = dividers * 2; state <= last; state += mustTouch ? 1 : 2) {
            const count = fewestPastures[others * states + (state - dividers * 2 & keep)]! + 1
            const at = (pasture | others) * states + state
            if (count >= fewestPastures[at]!) continue
            fewestPastures[at] = count
            firstPasture[at] = pasture
          }
          if (others === 0) break
        }
      }
    }
    const dividedEdges = (area: number, last: number): string[] => {
      const edges = new Set<string>()
      for (let rest = area, state = last; rest !== 0;) {
        const pasture = firstPasture[rest * states + state]!
        for (const edge of outlineEdges(pasture)) edges.add(edge)
        rest ^= pasture
        state -= between(sidesIn, pasture, rest) * 2
        if (between(sidesAtFenceIn, pasture, rest) > 0) state &= ~1
      }
      return [...edges]
    }

    for (const area of growSets(closedBefore.length > 0 ? [allPastures] : startTiles, adjacent, 0, besideNotDivisible)) {
      const around = outline(area)
      const weight = weigh(around)
      const mustTouchInside = mustTouch && !around.some(({ edge }) => touchesFence(edge))
      for (let dividers = 0; dividers < width; dividers += 1) {
        const state = dividers * 2 + Number(mustTouchInside)
        const newPastures = fewestPastures[area * states + state]! - pastures.length
        const kind = `${newPastures}|${weight + dividers}`
        if (fewestPastures[area * states + state] === NOT_POSSIBLE || newPastures < 2 || !isWanted({ kind, newPastures, edgeCount: around.length + dividers })) continue
        if (!closesOnly(area)) break
        yield { kind, newPastures, edges: dividedEdges(area, state) }
      }
    }
  }

  return { withOneNewPasture, withSeveralNewPastures }
}
