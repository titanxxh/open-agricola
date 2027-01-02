import type { FarmTilePosition, PlayerState } from '../contract/types'
import type { FenceValidationOptions } from './farmyard'
import { edgeEnds, getFarmyardTilePositions, positionKey } from './farmyard-geometry'
import { computeFencedRegions, getEnclosingEdges, getPhysicalEnclosingEdges, needsPhysicalFence, regionKey } from './farmyard-regions'
import { getPastureBorderKeys } from './farmyard-space-states'

export type PastureLayout = { kind: string; newPastures: number; newlyEnclosed: number; edges: string[] }
export type PastureLayoutFilter = (layout: { kind: string; newPastures: number; newlyEnclosed: number; edgeCount: number }) => boolean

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

function* growSets(starts: readonly number[], neighbors: readonly number[], firstTile = 0, alwaysReached = 0): Generator<number> {
  const sets = new Set(starts)
  for (const set of sets) {
    yield set
    for (let tile = firstTile; tile < neighbors.length; tile += 1) {
      if (!(set >> tile & 1) && (neighbors[tile]! & set || alwaysReached >> tile & 1)) sets.add(set | 1 << tile)
    }
  }
}

const isConnected = (area: number, neighbors: readonly number[]): boolean => {
  let reached = area & -area
  let pending = reached
  while (pending) {
    const tile = lowestTile(pending)
    const next = neighbors[tile]! & area & ~reached
    reached |= next
    pending = (pending & (pending - 1)) | next
  }
  return reached === area
}

export function* shortFenceLayouts(player: PlayerState, selectable: string[], max: number): Generator<string[]> {
  const vertices = new Set(player.fenceSegments.flatMap(({ edge }) => edgeEnds(edge)))
  const borders = getPastureBorderKeys(player)
  if (borders.size) {
    for (const tile of getFarmyardTilePositions(player)) {
      if (!borders.has(positionKey(tile))) continue
      for (const vertex of getPhysicalEnclosingEdges([tile]).flatMap(edgeEnds)) vertices.add(vertex)
    }
  }
  const candidates = selectable.map(edge => ({ edge, open: edgeEnds(edge).filter(end => !vertices.has(end)) }))
    .filter(({ open }) => open.length < 2)
  for (const { edge, open } of candidates) if (!open.length) yield [edge]
  if (max < 2) return
  for (const [i, first] of candidates.entries()) {
    for (const second of candidates.slice(i + 1)) {
      if (first.open[0] === second.open[0]) yield [first.edge, second.edge]
    }
  }
}

export const createPastureLayouts = (
  player: PlayerState,
  isOpen: (tile: FarmTilePosition) => boolean,
  kindOf: (edge: string) => string,
  policy: Pick<FenceValidationOptions, 'connectionPolicy' | 'allowedNewRegionTiles'> = {},
) => {
  const requireAdjacency = policy.connectionPolicy !== 'allowDisconnected'
  const allowed = policy.allowedNewRegionTiles && new Set(policy.allowedNewRegionTiles.map(positionKey))
  const canEnclose = (tile: FarmTilePosition) => isOpen(tile) && (!allowed || allowed.has(positionKey(tile)))
  const existing = new Set((player.fenceSegments ?? []).map(({ edge }) => edge))
  const closedRegions = (edges: string[]): FarmTilePosition[][] =>
    computeFencedRegions(new Set([...existing, ...edges]), player).filter(({ fenced }) => fenced).map((region) => region.tiles)
  const isIn = (region: readonly FarmTilePosition[], { row, col }: FarmTilePosition): boolean =>
    region.some((tile) => tile.row === row && tile.col === col)
  const closedBefore = closedRegions([])
  const borders = getPastureBorderKeys(player)
  const anchors = closedBefore.filter((region) => needsPhysicalFence(region, player)).flat()
  const notDivisible = closedBefore.filter((region) => !region.every(canEnclose)).flat()
  const tiles = getFarmyardTilePositions(player).filter((tile) => !borders.has(positionKey(tile)) && canEnclose(tile) && !isIn(notDivisible, tile))
  const setOf = (matches: (tile: FarmTilePosition, index: number) => boolean): number =>
    tiles.reduce((set, tile, index) => matches(tile, index) ? set | 1 << index : set, 0)
  const adjacent = tiles.map((tile) => setOf((other) => isNextTo(tile, other)))
  const besideNotDivisible = setOf((tile) => notDivisible.some((other) => isNextTo(tile, other)))
  const pastures = closedBefore.map((region) => setOf((tile) => isIn(region, tile))).filter((pasture) => pasture !== 0)
  const allPastures = pastures.reduce((all, pasture) => all | pasture, 0)

  const newSides = tiles.map((tile) => getEnclosingEdges([tile], player).filter((edge) => !existing.has(edge)))
  const startTiles = tiles.flatMap((tile, index) =>
    !requireAdjacency || !anchors.length || allPastures >> index & 1 || anchors.some((other) => isNextTo(tile, other)) ? 1 << index : [])
  const areas = () => {
    const starts = anchors.length && requireAdjacency ? [allPastures] : [allPastures, ...startTiles.map((tile) => tile | allPastures)]
    return growSets(starts, adjacent, 0, besideNotDivisible)
  }
  const optionalSides = (tile: FarmTilePosition) => {
    if (!borders.size) return []
    const required = getEnclosingEdges([tile], player)
    return getPhysicalEnclosingEdges([tile]).filter((edge) => !required.includes(edge) && !existing.has(edge))
  }
  const oldOptional = allowed ? [] : closedBefore.flat().flatMap(optionalSides)
  const newOptional = tiles.map(optionalSides)
  const supplements = (area: number) => borders.size
    ? [...oldOptional, ...tilesIn(area & ~allPastures).flatMap((tile) => newOptional[tile]!)] : []
  const allSides = newSides.flat()
  const dividers = allSides.filter((edge, index) => allSides.indexOf(edge) !== index)
  const kinds = [...new Set([...dividers, ...allSides, ...oldOptional, ...newOptional.flat()].map(kindOf))]
  const weightOf = (edge: string) => WEIGHT_BASE ** kinds.indexOf(kindOf(edge))
  const sides = newSides.map((edges, tile) => edges.map((edge) => ({
    edge,
    behind: setOf((_, other) => other !== tile && newSides[other]!.includes(edge)),
    weight: weightOf(edge),
  })))
  const open = sides.map((list) => list.reduce((set, { behind }) => set | behind, 0))
  const outline = (set: number) => tilesIn(set).flatMap((tile) => sides[tile]!.filter(({ behind }) => !(behind & set)))
  const outlineEdges = (set: number): string[] => outline(set).map(({ edge }) => edge).sort()
  const weigh = (around: ReturnType<typeof outline>): number => around.reduce((sum, { weight }) => sum + weight, 0)

  const closedKeys = new Set(closedBefore.map(regionKey))
  const closure = new Map<number, boolean>()
  const closesOnly = (area: number): boolean => {
    const known = closure.get(area)
    if (known !== undefined) return known
    const own = new Set(tilesIn(area).map((tile) => positionKey(tiles[tile]!)))
    const valid = closedRegions(outlineEdges(area)).every((region) => region.every((tile) => own.has(positionKey(tile))) || closedKeys.has(regionKey(region)))
    closure.set(area, valid)
    return valid
  }

  function* variants(area: number, newPastures: number, newlyEnclosed: number, weight: number, count: number,
    edges: () => string[], isWanted: PastureLayoutFilter): Generator<PastureLayout> {
    const optional = supplements(area)
    let base: string[] | undefined
    for (let extra = 0; extra <= optional.length; extra += 1) {
      if (extra) weight += weightOf(optional[extra - 1]!)
      const edgeCount = count + extra
      const kind = `${newPastures}|${newlyEnclosed}|${weight}`
      if (!edgeCount || !isWanted({ kind, newPastures, newlyEnclosed, edgeCount })) continue
      if (!base) {
        if (area && !closesOnly(area)) return
        base = edges()
      }
      yield { kind, newPastures, newlyEnclosed, edges: base.concat(optional.slice(0, extra)) }
    }
  }

  const withOnlyBorderFences = (isWanted: PastureLayoutFilter) => variants(0, 0, 0, 0, 0, () => [], isWanted)

  function* withOneNewPasture(isWanted: PastureLayoutFilter): Generator<PastureLayout> {
    for (const set of growSets(startTiles, open)) {
      const divided = pastures.find((pasture) => pasture & set)
      const rest = divided === undefined ? undefined : divided ^ set
      if (rest !== undefined && (rest < set || !isConnected(rest, open))) continue
      const around = outline(set)
      yield* variants(divided ?? set, 1, divided === undefined ? 1 : 0, weigh(around), around.length, () => outlineEdges(set), isWanted)
    }
  }

  function* withSeveralNewPastures(maxDividers: number, isWanted: PastureLayoutFilter): Generator<PastureLayout> {
    const size = 1 << tiles.length
    const sidesIn = new Uint8Array(size)
    for (let set = 1; set < size; set += 1) sidesIn[set] = sidesIn[set & set - 1]! + tilesIn(open[lowestTile(set)]! & set).length
    const between = (pasture: number, others: number): number =>
      sidesIn[pasture | others]! - sidesIn[pasture]! - sidesIn[others]!

    const width = Math.min(maxDividers, sidesIn[size - 1]!) + 1
    const fewestPastures = new Uint8Array(size * width).fill(NOT_POSSIBLE)
    const firstPasture = new Int32Array(size * width)
    fewestPastures[0] = 0
    for (let first = tiles.length - 1; first >= 0; first -= 1) {
      for (const pasture of growSets([1 << first], open, first + 1)) {
        const later = size - (2 << first) & ~pasture
        for (let others = later; ; others = others - 1 & later) {
          const dividers = between(pasture, others)
          const last = Math.min(width - 1, dividers + sidesIn[others]!)
          for (let state = dividers; state <= last; state += 1) {
            const count = fewestPastures[others * width + state - dividers]! + 1
            const at = (pasture | others) * width + state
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
        const pasture = firstPasture[rest * width + state]!
        for (const edge of outlineEdges(pasture)) edges.add(edge)
        rest ^= pasture
        state -= between(pasture, rest)
      }
      return [...edges]
    }

    for (const area of areas()) {
      const around = outline(area)
      const weight = weigh(around)
      const extension = area & ~allPastures
      for (let splits = 0; splits < width && splits <= sidesIn[allPastures]!; splits += 1) {
        const oldCount = fewestPastures[allPastures * width + splits]!
        if (oldCount === NOT_POSSIBLE) continue
        for (let cuts = 0; cuts + splits < width && cuts <= sidesIn[extension]!; cuts += 1) {
          const newlyEnclosed = fewestPastures[extension * width + cuts]!
          const newPastures = oldCount - pastures.length + newlyEnclosed
          if (newlyEnclosed === NOT_POSSIBLE || newPastures < 2) continue
          const dividers = splits + cuts
          yield* variants(area, newPastures, newlyEnclosed, weight + dividers, around.length + dividers,
            () => dividedEdges(allPastures, splits).concat(dividedEdges(extension, cuts)), isWanted)
        }
      }
    }
  }

  function* partitions(area: number, budget: number): Generator<{ count: number; newlyEnclosed: number; cuts: string[] }> {
    if (!area) {
      yield { count: 0, newlyEnclosed: 0, cuts: [] }
      return
    }
    const first = area & -area
    const neighbors = open.map((set, tile) => area >> tile & 1 ? set : 0)
    for (const group of growSets([first], neighbors)) {
      const rest = area ^ group
      const cut = outline(group).filter(({ behind }) => behind & rest).map(({ edge }) => edge)
      if (cut.length > budget) continue
      for (const further of partitions(rest, budget - cut.length)) {
        yield { count: further.count + 1, newlyEnclosed: further.newlyEnclosed + (group & allPastures ? 0 : 1), cuts: cut.concat(further.cuts) }
      }
    }
  }

  function* withAllPartitions(min: number, max: number, isWanted: PastureLayoutFilter = () => true): Generator<PastureLayout> {
    const withinBounds: PastureLayoutFilter = (layout) => layout.edgeCount >= min && layout.edgeCount <= max && isWanted(layout)
    for (const area of areas()) {
      const around = outline(area)
      if (around.length > max) continue
      const inside = tilesIn(area).reduce((count, tile) => count + tilesIn(open[tile]! & area).length, 0) / 2
      if (around.length + inside + supplements(area).length < min) continue
      const weight = weigh(around)
      for (const { count, newlyEnclosed, cuts } of partitions(area, max - around.length)) {
        yield* variants(area, count - pastures.length, newlyEnclosed, weight + cuts.length, around.length + cuts.length,
          () => outlineEdges(area).concat(cuts), withinBounds)
      }
    }
  }

  const canDivide = pastures.some(pasture => tilesIn(pasture).length > 1)
  return { canDivide, withOnlyBorderFences, withOneNewPasture, withSeveralNewPastures, withAllPartitions }
}

export const previousPastureEdges = (player: PlayerState): string[] => {
  const retained = new Set(player.fenceSegments.map(({ edge }) => edge))
  return [...new Set(player.pastures.flatMap(({ tiles }) => getEnclosingEdges(tiles, player)))].filter((edge) => !retained.has(edge))
}
