import { describe, expect, it } from 'vitest'
import type { FarmTilePosition, FarmyardSpaceState, PlayerState } from '../../contract/types'
import { getAdjacentTilesForEdge, getFarmyardTilePositions, isFarmyardBorderEdge, positionKey } from '../farmyard-geometry'
import { computeFencedRegions, getEnclosingEdges, getPhysicalEnclosingEdges, regionKey } from '../farmyard-regions'
import { createPastureLayouts, shortFenceLayouts, type PastureLayout } from '../pasture-layouts'

type Tile = [row: number, col: number]
const toPosition = ([row, col]: Tile): FarmTilePosition => ({ row, col })
const isAdjacent = (left: FarmTilePosition, right: FarmTilePosition): boolean =>
  Math.abs(left.row - right.row) + Math.abs(left.col - right.col) === 1

const farmWith = (pastures: Tile[][], states: FarmyardSpaceState[] = [], extensions: Tile[][] = []): PlayerState => {
  const player = {
    roomTiles: [], fields: [], farmyardSpaceStates: states,
    farmyardExtensions: extensions.map((tiles, index) => ({ id: `extension-${index}`, tiles: tiles.map(toPosition) })),
    pastures: pastures.map((tiles, index) => ({ id: `pasture-${index}`, tiles: tiles.map(toPosition), animalType: null, animalCount: 0 })),
  } as unknown as PlayerState
  player.fenceSegments = [...new Set(player.pastures.flatMap(({ tiles }) => getEnclosingEdges(tiles ?? [], player)))].map((edge) => ({ edge, type: 'fence' }))
  return player
}

const closedRegions = (player: PlayerState, newEdges: string[] = []): FarmTilePosition[][] =>
  computeFencedRegions(new Set([...player.fenceSegments.map(({ edge }) => edge), ...newEdges]), player)
    .filter(({ fenced }) => fenced).map(({ tiles }) => tiles)

const countNewPastures = (player: PlayerState, isOpen: (tile: FarmTilePosition) => boolean, newEdges: string[]): number | undefined => {
  const closedBefore = closedRegions(player)
  const keysBefore = new Set(closedBefore.map(regionKey))
  const closed = closedRegions(player, newEdges)
  const regionOf = (tile: FarmTilePosition) => closed.findIndex((tiles) => tiles.some((other) => positionKey(other) === positionKey(tile)))
  if (closed.length === 0 || !closed.every((tiles) => keysBefore.has(regionKey(tiles)) || tiles.every(isOpen))) return undefined
  if (newEdges.some((edge) => {
    const [here, there] = getAdjacentTilesForEdge(edge).map(regionOf)
    return here === there
  })) return undefined
  const oldKeys = new Set(closedBefore.flat().map(positionKey))
  const enclosed = closed.flat().filter((tile) => !oldKeys.has(positionKey(tile)))
  if (enclosed.length === 0) return closed.length - closedBefore.length
  const oldPastures = closedBefore.filter((tiles) => getEnclosingEdges(tiles, player).length > 0).flat()
  const reached = oldPastures.length > 0 ? [...oldPastures] : [enclosed[0]!]
  for (const tile of reached) reached.push(...enclosed.filter((other) => isAdjacent(tile, other) && !reached.some((known) => positionKey(known) === positionKey(other))))
  return enclosed.every((tile) => reached.some((known) => positionKey(known) === positionKey(tile))) ? closed.length - closedBefore.length : undefined
}

const countFences = (player: PlayerState, newEdges: string[]): string => {
  const onBorder = newEdges.filter((edge) => isFarmyardBorderEdge(player, edge)).length
  return `${onBorder} on the border, ${newEdges.length - onBorder} inside`
}

type FoundLayout = { fences: string; newPastures: number; newlyEnclosed: number; edges: string }

const fewestNewPastures = (layouts: FoundLayout[]): [fences: string, pastures: number][] => {
  const fewest = new Map<string, number>()
  for (const { fences, newPastures } of layouts) fewest.set(fences, Math.min(newPastures, fewest.get(fences) ?? Infinity))
  return [...fewest].sort(([left], [right]) => left.localeCompare(right))
}

const block: Tile[] = [[0, 3], [0, 4], [1, 3], [1, 4]]
const eelFarm: FarmyardSpaceState = { spaceKey: '0-3', sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true }

describe('layouts of new pastures', () => {
  it.each<[string, Tile[][], Tile[], { states?: FarmyardSpaceState[]; used?: Tile[]; fencesRemoved?: boolean; extension?: Tile[]; stray?: string }?]>([
    ['on an empty farm', [], block],
    ['with a disconnected old edge', [], block, { stray: 'V-0-0' }],
    ['on an extension', [], [[-1, 3], [-1, 4], [0, 3], [0, 4]], { extension: [[-1, 3], [-1, 4]] }],
    ['beside a pasture', [[[0, 2]]], block],
    ['inside a pasture and next to it, with a space too far away', [[[0, 0], [0, 1], [1, 0], [1, 1]]], [[0, 2], [2, 4]]],
    ['between two pastures', [[[0, 0]], [[2, 0]]], [[1, 0], [1, 1], [1, 2], [0, 1]]],
    ['around a natural border', [], [[0, 2], [1, 2], [1, 3], [1, 4], [0, 4]], { states: [eelFarm] }],
    ['next to a used space with fences on three sides', [[[1, 1], [0, 1], [0, 2], [0, 3], [1, 3]]], [[2, 1], [2, 2], [2, 3]]],
    ['at both ends of a pasture with a blocked space', [[[0, 1], [0, 2], [0, 3]]], [[0, 0], [0, 4], [1, 3], [1, 4]], { used: [[0, 1]] }],
    ['beside a pasture and beside another one with a blocked space', [[[0, 0]], [[0, 3], [0, 4]]], [[0, 1], [1, 0], [1, 1], [1, 3], [1, 4]], { used: [[0, 4]] }],
    ['beside a fenced region with a used space', [[[0, 0]], [[0, 1], [0, 2]]], [[1, 0], [1, 1], [2, 0], [2, 1]], { used: [[0, 2]] }],
    ['after the fences of its pastures were removed', [[[0, 3]], [[0, 4], [1, 4]]], block, { fencesRemoved: true }],
    ['between natural borders far from the old fences', [[[1, 1], [1, 2], [1, 3], [1, 4]]], [[0, 4], [2, 4]], { states: ['0-1', '0-2', '0-3', '2-1', '2-2', '2-3'].map((spaceKey) => ({ ...eelFarm, spaceKey })) }],
  ])('are complete, legal and priced by their kind, %s', (scenario, pastures, openTiles, { states = [], used = [], fencesRemoved = false, extension, stray } = {}) => {
    const player = farmWith(pastures, states, extension ? [extension] : [])
    if (stray) player.fenceSegments.push({ type: 'fence', edge: stray })
    if (fencesRemoved) player.fenceSegments = []
    const open = new Set([...pastures.flat(), ...openTiles].map(toPosition).map(positionKey))
    for (const tile of used) open.delete(positionKey(toPosition(tile)))
    const isOpen = (tile: FarmTilePosition): boolean => open.has(positionKey(tile))
    const existing = new Set(player.fenceSegments.map(({ edge }) => edge))
    const edges = [...new Set(getFarmyardTilePositions(player).filter(isOpen).flatMap((tile) => getEnclosingEdges([tile], player)))].filter((edge) => !existing.has(edge))
    const borderKeys = new Set(states.map(({ spaceKey }) => spaceKey))
    const optional = (edge: string) => getAdjacentTilesForEdge(edge).some((tile) => borderKeys.has(positionKey(tile)))
    const oldTiles = new Set(closedRegions(player).flat().map(positionKey))
    const check = (newEdges: string[]): FoundLayout[] => {
      const newPastures = newEdges.length > 0 ? countNewPastures(player, isOpen, newEdges) : undefined
      if (newPastures === undefined) return []
      const newlyEnclosed = closedRegions(player, newEdges).filter(tiles => tiles.every(tile => !oldTiles.has(positionKey(tile)))).length
      return [{ fences: countFences(player, newEdges), newPastures, newlyEnclosed, edges: newEdges.map((edge) => optional(edge) ? 'border' : edge).sort().join() }]
    }
    const allowed = Array.from({ length: 2 ** edges.length }, (_none, set) => edges.filter((_edge, index) => set >> index & 1))
      .flatMap((selected) => {
        const found = check(selected)
        if (!states.length || (selected.length && !found.length)) return found
        const possible = closedRegions(player, selected).flat().flatMap((tile) => getPhysicalEnclosingEdges([tile]))
          .filter((edge) => optional(edge) && !existing.has(edge))
        return found.concat(possible.flatMap((_, index) => check(selected.concat(possible.slice(0, index + 1)))))
      })
    expect(allowed.length).toBeGreaterThan(20)
    if (scenario === 'on an empty farm') expect(allowed).toHaveLength(40)

    const selectable = [...new Set(getFarmyardTilePositions(player).flatMap(tile => getPhysicalEnclosingEdges([tile])))]
      .filter(edge => !existing.has(edge))
    const short = [...shortFenceLayouts(player, selectable, 2)].flatMap(check)
    const pairs = selectable.flatMap((edge, index) => [[edge], ...selectable.slice(index + 1).map(other => [edge, other])])
    expect(short.map(layout => layout.edges).sort()).toEqual(pairs.flatMap(check).map(layout => layout.edges).sort())
    const layouts = createPastureLayouts(player, isOpen, (edge) => String(isFarmyardBorderEdge(player, edge)))
    const supplemental = [...layouts.withOnlyBorderFences(() => true)].flatMap((layout) => check(layout.edges))
    expect(supplemental).toEqual(allowed.filter(({ newPastures }) => newPastures === 0))
    const inspect = ({ kind, newlyEnclosed, edges }: PastureLayout) => ({ kind, newlyEnclosed, found: check(edges) })
    const single = [...layouts.withOneNewPasture(() => true)].map(inspect)
    expect(single.flatMap(({ found }) => found.map((layout) => layout.edges)).sort())
      .toEqual(allowed.filter(({ newPastures }) => newPastures === 1).map((layout) => layout.edges).sort())

    const several = [...layouts.withSeveralNewPastures(edges.length, () => true)].map(inspect)
    expect(several.filter(({ found }) => !found.some(({ newPastures }) => newPastures > 1))).toEqual([])
    const found = [...single, ...several].flatMap(({ found }) => found)
    expect(fewestNewPastures(supplemental.concat(found))).toEqual(fewestNewPastures(allowed))
    const all = [...layouts.withAllPartitions(1, 15)]
    const partitions = all.flatMap(({ edges }) => check(edges))
    expect(partitions.map(({ newPastures }) => newPastures)).toEqual(all.map(({ newPastures }) => newPastures))
    expect(partitions.map(({ newlyEnclosed }) => newlyEnclosed)).toEqual(all.map(({ newlyEnclosed }) => newlyEnclosed))
    expect(partitions.map(({ edges }) => edges).sort())
      .toEqual(allowed.filter(({ edges }) => edges.split(',').length <= 15).map(({ edges }) => edges).sort())

    const legal = [...single, ...several].filter(({ found }) => found.length > 0)
    expect(legal.filter(layout => layout.found.some(found => found.newlyEnclosed !== layout.newlyEnclosed))).toEqual([])
    const prices = legal.flatMap(({ kind, found }) => found.map(({ fences, newPastures, newlyEnclosed }) =>
      `${kind}: ${newPastures} net, ${newlyEnclosed} newly enclosed, ${fences}`))
    expect(new Set(prices).size).toBe(new Set(legal.map(({ kind }) => kind)).size)
  })

  it('have few kinds on the largest farm', () => {
    const player = farmWith([], [], [[[-1, 0], [-1, 1]], [[3, 3], [3, 4]]])
    const rooms = new Set(['1-0', '2-0'])
    const layouts = createPastureLayouts(player, (tile) => !rooms.has(positionKey(tile)), () => '')
    const kinds = new Set<string>()
    const isNewKind = ({ kind }: { kind: string }): boolean => !kinds.has(kind)
    for (const { kind } of layouts.withOneNewPasture(isNewKind)) kinds.add(kind)
    for (const { kind } of layouts.withSeveralNewPastures(15, isNewKind)) kinds.add(kind)
    expect(kinds.size).toBeGreaterThan(50)
    expect(kinds.size).toBeLessThan(300)
  })
})
