import type { Resource } from '../../../../shared/contract/types'
import type { SeasonId } from '../../../../shared/seasons/types'
import {
  extendedResourceKeyList,
  winterFishingLastFrozenRound,
} from '../../../../shared/contract/state-constants'
import { EXPANSION_BOARD_WIDTH } from '../../../../shared/domain/expansion-boards'

export const landscapes = {
  meadow: 'ui.boardStyle.meadow',
  valley: 'ui.boardStyle.valley',
  ink: 'ui.boardStyle.ink',
} as const
export type Landscape = keyof typeof landscapes
export type Rect = { left: number; top: number; width: number; height: number }
export type Stock = Readonly<Partial<Resource>>
export type Site = Rect & { disabled: boolean; stock: Stock; id: string; round: number; x: number; y: number; seed: number }
export type MapPlan = {
  width: number
  height: number
  rail: number
  count: number
  sites: Site[]
  season?: SeasonId
  frozen?: boolean
}

export function seasonConditions(season: SeasonId | undefined, round: number) {
  return { season, frozen: season === 'winter' && round <= winterFishingLastFrozenRound }
}

export function sameScenery(a: MapPlan, b: MapPlan) {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.count === b.count &&
    a.rail === b.rail &&
    a.season === b.season &&
    a.frozen === b.frozen &&
    a.sites.length === b.sites.length &&
    a.sites.every((p, i) => {
      const q = b.sites[i]
      return (
        p.id === q.id &&
        p.round === q.round &&
        p.left === q.left &&
        p.top === q.top &&
        p.width === q.width &&
        p.height === q.height
      )
    })
  )
}

export function sameStock(a: Stock, b: Stock) {
  return a === b || extendedResourceKeyList.every((key) => (a[key] ?? 0) === (b[key] ?? 0))
}

export const roundArt = {
  fencing: [0, 47, 153],
  'sheep-market': [1, 35, 165],
  'grain-utilization': [2, 93, 107],
  'major-improvement': [3, 73, 127],
  'western-quarry': [4, 66, 134],
  'pig-market': [5, 79, 121],
  'vegetable-seeds': [6, 81, 119],
  'eastern-quarry': [7, 60, 140],
  'cattle-market': [8, 74, 126],
  'wish-children': [9, 71, 129],
  'urgent-wish-children': [10, 77, 123],
  cultivation: [11, 22, 173],
  'house-redevelopment': [12, 143, 57],
  'farm-redevelopment': [13, 146, 54],
} as const

export const extensionEdge = (map: MapPlan) => map.width - 830 - map.rail

export const expansionBoards = (map: MapPlan) =>
  Array.from({ length: map.rail / EXPANSION_BOARD_WIDTH }, (_, i) => {
    const left = extensionEdge(map) + i * EXPANSION_BOARD_WIDTH
    const sites = map.sites.filter((p) => p.left >= left && p.left < left + EXPANSION_BOARD_WIDTH)
    return { left, sites, watered: sites.some((p) => p.id === 'irrigation') }
  })

export const betweenSites = (sites: Site[], y: number, height: number) =>
  sites.every((p) => y - height > p.top + p.height || y < p.top + 6)

export function site(id: string, box: Rect, round = 0, stock: Stock = {}, disabled = false): Site {
  const { left, top, width, height } = box
  const x = left + width / 2
  const y = top + height / 2
  const seed = (Array.from(id).reduce((v, c) => (31 * v + c.charCodeAt(0)) >>> 0, round) % 2029) / 2029
  return { id, disabled: !!id && disabled, stock: id ? stock : {}, left, top, width, height, x, y, seed, round }
}

export const isAcross = (box: Rect) => box.height <= 80 && box.width > 100
export const isTall = (box: Rect) => box.height > 280

export function sceneCenter(p: Site, style: Landscape) {
  if (!p.id) return [p.x, p.y]
  if (isTall(p)) return [p.x, p.top + 590]
  if (isAcross(p)) return [p.left + 23, p.y]
  if (p.id === 'farm-expansion' || p.id === 'house-building-56') return [p.left + 23, p.top + 62]
  if (p.id === 'resource-trade-6') return [p.left + 26, p.top + 50]
  if (style === 'ink') {
    if (p.round) return [p.x, p.y - 12]
    if (p.height >= 110) return [p.x, p.y - 17]
    return [p.x, Math.max(41, p.y - 16)]
  }
  if (style === 'valley') {
    const offset = p.round ? 16 : p.height >= 110 ? 21 : 18
    return [p.x, Math.max(p.round ? 61 : 46, p.y - offset)]
  }
  return [p.x, p.y - (p.round ? 2 : 3)]
}
