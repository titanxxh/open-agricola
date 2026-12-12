import { livestock, type Animal } from './animals'
import { stampTile } from './atlas'
import { paintBundle } from './bundles'
import { cargoFor } from './gathering'
import { line, oval, path, shadow, sin, type Brush } from './drawing'
import { at, grass } from './effects'
import { extendedResourceKeyList } from '../../../../shared/contract/state-constants'
import type { Landscape, MapPlan, Site, Stock } from './sites'

export type Arrival = { from: Stock; age: number }
export type Arrivals = { start: number; from: Map<string, Stock> }

export function arrivals(previous: MapPlan | undefined, next: MapPlan, start: number): Arrivals | undefined {
  if (!previous || previous.count !== next.count || previous.rail !== next.rail) return
  const stocks = new Map(previous.sites.map((p) => [p.id, p.stock]))
  const from = new Map<string, Stock>()
  for (const p of next.sites) {
    if (!p.id || p.disabled) continue
    const before = stocks.get(p.id) ?? {}
    if (extendedResourceKeyList.some((k) => (p.stock[k] ?? 0) > (before[k] ?? 0))) {
      from.set(p.id, before)
    }
  }
  if (from.size) return { start, from }
}

export const arrivalDuration = 0.7
export function entryProgress(arrival: Arrival | undefined, key: keyof Stock, index: number) {
  if (!arrival) return 1
  const added = index - (arrival.from[key] ?? 0)
  if (added < 0) return 1
  const delay = Math.min(added, 4) * 0.055
  return Math.max(0, Math.min(1, (arrival.age - delay) / 0.46))
}

function log(c: Brush) {
  line(c, '#472718', 10, 0, 0, 15, -8)
  line(c, '#95522e', 7.6, 0, -0.4, 15, -8.4)
  line(c, '#ce8b4d', 2.1, 0, -2.4, 14, -10)
  line(c, '#693918', 1, 6, -1, 15, -6)
  oval(c, 0, 0, 5.5, 5.1, '#4c2914')
  oval(c, 0, 0, 4.3, 3.9, '#ffdc86')
  oval(c, 0.4, 0.3, 2.9, 2.4, '#b26a32')
  oval(c, 0.5, 0, 1.6, 1.4, '#f7b355')
}

function clay(c: Brush) {
  path(c, 'M-7 3L-7 -3L-1 -7L8 -6L8 0L2 4Z', '#bd4c25', '#632e18', 1.3)
  path(c, 'M-7 -3L-1 -7L8 -6L2 -2Z', '#ffad65')
  path(c, 'M2 -2L8 -6V0L2 4Z', '#873515')
  line(c, '#ffce8f', 1, -6, -3, 1, -2)
}

function stone(c: Brush) {
  path(c, 'M-8 0L-4 -7L4 -8L8 -3L7 2L2 4L-6 3Z', '#88888d', '#3e3630', 1.3)
  path(c, 'M-8 0L-4 -7L4 -8L1 -4Z', '#fff6da')
  path(c, 'M-8 0L1 -4L5 1L-1 3L-6 3Z', '#ccc6bd')
  line(c, '#595354', 1, 1, -3, 4, 0)
}

function bread(c: Brush) {
  oval(c, 0, 0, 8.5, 5.9, '#633816', -0.24)
  oval(c, 0, -0.5, 7.4, 4.6, '#c16b27', -0.24)
  oval(c, -0.5, -1.8, 6.4, 3.6, '#f8b84d', -0.23)
  for (const d of [-4, 0, 4]) line(c, '#fff0a9', 1.55, d - 1, -4 - d * 0.21, d + 1, -1 - d * 0.21)
}

function reed(c: Brush) {
  for (let i = -2; i <= 2; i++) {
    line(c, '#695020', 2.75, i * 2, 3, i * 2.3, -21 + (i % 2) * 2)
    line(c, i % 2 ? '#e6a343' : '#fbd971', 1.46, i * 2, 2, i * 2.3, -21 + (i % 2) * 2)
  }
  line(c, '#643117', 4, -4.6, -7, 4.6, -8)
  line(c, '#c5824e', 1.7, -4.6, -8, 4.6, -9)
}

const pieces = { wood: log, clay, stone, food: bread, reed }
type Material = keyof typeof pieces
const materials: Material[] = ['wood', 'clay', 'reed', 'stone', 'food']

function cart(c: Brush, count: number, t: number) {
  const width = Math.min(55, 30 + 6 * count)
  c.translate(5 + 2.3 * sin(t * 1.2), -5 + 0.9 * sin(t * 1.2))
  shadow(c, 0, 14, width * 0.58)
  for (const side of [-1, 1]) {
    const x = side * width * 0.32
    oval(c, x, 10, 5.8, 5.8, '#3f281a')
    oval(c, x, 10, 4, 4, '#a77340')
    oval(c, x, 10, 2.1, 2.1, '#392e21')
  }
  c.save()
  c.scale(width / 32, 1)
  path(c, 'M-16 -1H16L13 9H-13Z', '#ae6231', '#4a2e19', 1.7)
  line(c, '#edb96a', 2, -15, 0, 15, 0)
  line(c, '#7b4128', 1, -13, 5, 13, 5)
  for (const x of [-10, 10]) line(c, '#453226', 2.3, x, -1, x, 8)
  c.restore()
  c.translate(0, -2)
}

function pile(c: Brush, key: Material, n: number, t: number, arrival?: Arrival) {
  const bundle = key === 'reed'
  const pitch = key === 'wood' || bundle ? 10 : 14
  const columns = Math.min(7, Math.ceil(Math.sqrt(2 * n + 0.25) - 0.5))
  const rows: number[] = []
  for (let left = Math.min(56, n); left > 0; ) {
    const width = columns - (n <= 15 ? rows.length : rows.length % 2)
    const visible = Math.min(left, width)
    rows.push(visible)
    left -= visible
  }
  const step = bundle ? 9.5 : 8.3
  const scale = Math.min(
    1.05,
    61 / (pitch * columns + (key === 'wood' ? 15 : 0)),
    (key === 'wood' || key === 'clay' ? 32 : 42) / (rows.length * step + (bundle ? 13 : 0)),
  )
  c.scale(scale, scale)
  shadow(c, 0, 3, pitch * columns * 0.7 + 4)
  let index = bundle ? Math.min(56, n) : 0
  for (let level = 0; level < rows.length; level++) {
    const row = bundle ? rows.length - level - 1 : level
    if (bundle) index -= rows[row]
    for (let i = rows[row] - 1; i >= 0; i--) {
      const offset = i - (rows[row] - 1) * 0.5
      const x = offset * pitch + (key === 'wood' ? -7 : 0)
      const y = -row * step + Math.abs(offset) * 0.46
      c.save()
      const progress = entryProgress(arrival, key, index + i)
      const lift =
        progress === 1
          ? 0
          : progress < 0.72
            ? 13 * (1 - (progress / 0.72) ** 2)
            : 1.7 * sin(((progress - 0.72) * Math.PI) / 0.28)
      c.translate(x, y - lift)
      if (bundle) c.rotate(offset * 0.14 + 0.06 * sin(t * 1.4 + i) + row * 0.064)
      else c.rotate(sin(i * 4 + row * 5) * 0.084)
      pieces[key](c)
      c.restore()
    }
    if (!bundle) index += rows[row]
  }
}

export function materialPiles(p: Site, style: Landscape) {
  const goods = materials.filter((key) => (p.stock[key] ?? 0) > 0 && !(key === 'food' && p.id === 'fishing'))
  if (!goods.length) return []
  const quarry = p.id === 'eastern-quarry' || p.id === 'western-quarry'
  const width = (p.round ? 100 : 68) / goods.length
  return goods.map((key, i) => {
    const cargo = cargoFor(p.id, key)
    const mixed = goods.length > 1
    let x = 0,
      y = 11
    if (quarry) {
      if (cargo === 'blocks') x = -17
      y = style === 'meadow' ? 32 : 25
    } else if (cargo === 'boards') {
      x = 4
      y = 14
    } else if (cargo === 'raft') {
      x = 4
      y = 16
    } else if (key === 'food' && style !== 'meadow') {
      x = 19
      y = 5
    } else if (p.round && style !== 'meadow') {
      y = 34
    }
    if (mixed) x = (i - (goods.length - 1) / 2) * width
    const scale = mixed ? width / 64 : p.round ? 1.12 : cargo ? 0.88 : 1
    return { key, cargo, count: p.stock[key] ?? 0, x, y, scale }
  })
}

export function paintStock(c: Brush, p: Site, style: Landscape, t: number, arrival?: Arrival) {
  for (const { key, cargo, count, x, y, scale } of materialPiles(p, style)) {
    at(c, x, y, () => {
      c.scale(scale, scale)
      if (cargo === 'rocks') cart(c, count, t)
      if (cargo && paintBundle(c, cargo, count, t, (i) => entryProgress(arrival, key, i))) return
      pile(c, key, count, t, arrival)
    })
  }
}

export const paddocks: Partial<Record<string, Animal>> = {
  'sheep-market': 'sheep',
  'pig-market': 'boar',
  'cattle-market': 'cattle',
}

export function grazing(
  c: Brush,
  animal: Animal,
  stock: Stock,
  t: number,
  style: Landscape,
  winter: boolean,
  homesteads?: HTMLImageElement,
  arrival?: Arrival,
) {
  const n = stock[animal] ?? 0
  const count = Math.min(n, 14)
  const large = style === 'ink' && homesteads && count > 0
  if (large) {
    const tile = animal === 'sheep' ? 6 : animal === 'boar' ? 10 : 11
    const step = 1 - entryProgress(arrival, animal, 0)
    stampTile(
      c,
      homesteads,
      tile,
      (count > 1 ? -19 : 0) - 12 * step,
      (count > 1 ? 23 : 34) - 4 * sin(Math.PI * step),
      count > 1 ? 67 : 82,
    )
  }
  if (!n || large) {
    at(c, animal === 'boar' ? 33 : -33, 23, () => grass(c, t, winter))
  }
  const lineSize = count > 9 ? 5 : count > 4 ? 3 : 2
  const rows = Math.ceil(count / lineSize)
  for (let i = large ? 1 : 0; i < count; i++) {
    const row = Math.floor(i / lineSize)
    const cols = Math.min(lineSize, count - row * lineSize)
    const x = ((i % lineSize) - (cols - 1) * 0.5) * (88 / lineSize)
    const y = (style === 'meadow' ? 3 : 16) + (row - (rows - 1) * 0.5) * 18 + (i % 2 ? 4 : -2)
    const size = (count > 9 ? 0.57 : count > 4 ? 0.79 : count > 1 ? 0.94 : 1.17) * (i % 3 === 1 ? 0.85 : 1)
    const stride = count === 1 ? 24 : count < 5 ? 9 : 4
    const step = 1 - entryProgress(arrival, animal, i)
    at(c, x - 14 * step, y - 6 * sin(Math.PI * step), () => livestock(c, animal, t + i * 1.21, stride, size))
  }
}
