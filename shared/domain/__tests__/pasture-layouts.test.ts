import { describe, expect, it } from 'vitest'
import type { FarmTilePosition, FarmyardSpaceState, PlayerState } from '../../contract/types'
import { getFarmyardTilePositions, isFarmyardBorderEdge, positionKey } from '../farm'
import { getEdgeVertices } from '../farmyard'
import { computeFencedRegions, getEnclosingEdges, regionKey } from '../farmyard-regions'
import { createPastureLayouts } from '../pasture-layouts'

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

const tilesBeside = (edge: string): FarmTilePosition[] => {
  const [kind, row, col] = edge.split('-')
  const tile = { row: Number(row), col: Number(col) }
  return [tile, kind === 'H' ? { ...tile, row: tile.row - 1 } : { ...tile, col: tile.col - 1 }]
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
    const [here, there] = tilesBeside(edge).map(regionOf)
    return here === there
  })) return undefined
  const fencedCorners = new Set(player.fenceSegments.flatMap(({ edge }) => getEdgeVertices(edge)).map(positionKey))
  if (fencedCorners.size > 0 && !newEdges.flatMap(getEdgeVertices).some((corner) => fencedCorners.has(positionKey(corner)))) return undefined
  const enclosed = closed.filter((tiles) => tiles.every(isOpen)).flat()
  const oldPastures = closedBefore.flat()
  const reached = oldPastures.length > 0 ? [...oldPastures] : [enclosed[0]!]
  for (const tile of reached) reached.push(...enclosed.filter((other) => isAdjacent(tile, other) && !reached.some((known) => positionKey(known) === positionKey(other))))
  return enclosed.every((tile) => reached.some((known) => positionKey(known) === positionKey(tile))) ? closed.length - closedBefore.length : undefined
}

const countFences = (player: PlayerState, newEdges: string[]): string => {
  const onBorder = newEdges.filter((edge) => isFarmyardBorderEdge(player, edge)).length
  return `${onBorder} on the border, ${newEdges.length - onBorder} inside`
}

type FoundLayout = { fences: string; newPastures: number; edges: string }

const fewestNewPastures = (layouts: FoundLayout[]): [fences: string, pastures: number][] => {
  const fewest = new Map<string, number>()
  for (const { fences, newPastures } of layouts) fewest.set(fences, Math.min(newPastures, fewest.get(fences) ?? Infinity))
  return [...fewest].sort(([left], [right]) => left.localeCompare(right))
}

const block: Tile[] = [[0, 3], [0, 4], [1, 3], [1, 4]]
const eelFarm: FarmyardSpaceState = { spaceKey: '0-3', sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true }

describe('layouts of new pastures', () => {
  it.each<[string, Tile[][], Tile[], { states?: FarmyardSpaceState[]; used?: Tile[]; fencesRemoved?: boolean }?]>([
    ['on an empty farm', [], block],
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
  ])('are complete, legal and priced by their kind, %s', (_, pastures, openTiles, { states = [], used = [], fencesRemoved = false } = {}) => {
    const player = farmWith(pastures, states)
    if (fencesRemoved) player.fenceSegments = []
    const open = new Set([...pastures.flat(), ...openTiles].map(toPosition).map(positionKey))
    for (const tile of used) open.delete(positionKey(toPosition(tile)))
    const isOpen = (tile: FarmTilePosition): boolean => open.has(positionKey(tile))
    const existing = new Set(player.fenceSegments.map(({ edge }) => edge))
    const edges = [...new Set(getFarmyardTilePositions(player).filter(isOpen).flatMap((tile) => getEnclosingEdges([tile], player)))].filter((edge) => !existing.has(edge))
    const check = (newEdges: string[]): FoundLayout[] => {
      const newPastures = newEdges.length > 0 ? countNewPastures(player, isOpen, newEdges) : undefined
      return newPastures === undefined ? [] : [{ fences: countFences(player, newEdges), newPastures, edges: newEdges.toSorted().join() }]
    }
    const allowed = Array.from({ length: 2 ** edges.length }, (_none, set) => edges.filter((_edge, index) => set >> index & 1)).flatMap(check)
    expect(allowed.length).toBeGreaterThan(20)

    const layouts = createPastureLayouts(player, isOpen, (edge) => String(isFarmyardBorderEdge(player, edge)))
    const single = [...layouts.withOneNewPasture(() => true)].map((layout) => ({ kind: layout.kind, found: check(layout.edges) }))
    expect(single.flatMap(({ found }) => found.map((layout) => layout.edges)).sort())
      .toEqual(allowed.filter(({ newPastures }) => newPastures === 1).map((layout) => layout.edges).sort())

    const several = [...layouts.withSeveralNewPastures(edges.length, () => true)].map((layout) => ({ kind: layout.kind, found: check(layout.edges) }))
    expect(several.filter(({ found }) => !found.some(({ newPastures }) => newPastures > 1))).toEqual([])
    expect(fewestNewPastures([...single, ...several].flatMap(({ found }) => found))).toEqual(fewestNewPastures(allowed))

    const legal = [...single, ...several].filter(({ found }) => found.length > 0)
    const prices = legal.flatMap(({ kind, found }) => found.map(({ fences, newPastures }) => `${kind}: ${newPastures} new, ${fences}`))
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
