import type { SeasonId } from '../../../../shared/seasons/types'
import { stampTile } from './atlas'
import { glow, line, oval, type Brush } from './drawing'
import { sceneCenter, type Landscape, type Site } from './sites'

const locations = {
  forest: { frame: 0, size: 86, material: 'wood', cargo: 'logs' },
  grove: { frame: 1, size: 79, material: 'wood', cargo: 'boards' },
  copse: { frame: 2, size: 61, material: 'wood', cargo: 'branches' },
  'riverbank-forest': { frame: 3, size: 88, material: 'wood', cargo: 'raft' },
  'clay-pit': { frame: 4, size: 72, material: 'clay', cargo: 'bricks' },
  hollow: { frame: 5, size: 82, material: 'clay', cargo: 'baskets' },
  'western-quarry': { frame: 6, size: 103, material: 'stone', cargo: 'rocks' },
  'eastern-quarry': { frame: 7, size: 108, material: 'stone', cargo: 'blocks' },
} as const

export type Location = keyof typeof locations
export type Cargo = (typeof locations)[Location]['cargo']
export type GatheringArt = { sites?: HTMLImageElement; woods?: HTMLImageElement; season?: SeasonId }

const editions: Partial<Record<string, Location>> = {
  'grove-56': 'grove',
  'copse-56': 'copse',
  'hollow-4': 'hollow',
  'hollow-56': 'hollow',
  'riverbank-forest-56': 'riverbank-forest',
}

export function locationFor(id: string): Location | undefined {
  if (Object.hasOwn(locations, id)) return id as Location
  return Object.hasOwn(editions, id) ? editions[id] : undefined
}

export function cargoFor(id: string, key: keyof Site['stock']): Cargo | undefined {
  const location = locationFor(id)
  if (!location) return undefined
  const { material, cargo } = locations[location]
  return key === material ? cargo : undefined
}

export function locationFrame(location: Location, season?: SeasonId) {
  const { frame, material } = locations[location]
  if (material === 'wood' && (season === 'spring' || season === 'autumn')) {
    return { sheet: 'woods', index: frame + (season === 'autumn' ? 4 : 0) } as const
  }
  return { sheet: 'sites', index: frame + (season === 'winter' ? 8 : 0) } as const
}

export function landmarkLayout(location: Location, p: Site, style: Landscape) {
  const { size } = locations[location]
  const low = style === 'meadow'
  const width = low ? Math.round(size * (p.round ? 0.91 : 0.82)) : size
  const base = p.round ? (low ? 45 : 39) : low || p.height >= 100 ? 23 : 16
  return { width, base }
}

function landing(c: Brush, x: number, y: number, style: Landscape, snow: boolean) {
  const bank = new Path2D(
    'M-49 -22Q-44 -8 -22 -12C0 -17 19 -17 32 -9Q42 -5 37 3Q33 10 22 10Q12 15 -3 13C-15 13 -26 7 -35 11Q-43 13 -45 20',
  )
  c.save()
  c.translate(x, y + 12)
  const water = snow ? '#87bbd5' : style === 'ink' ? '#4e92ac' : '#328e9c'
  const fade = (color: string) => {
    const edge = c.createLinearGradient(-54, 0, -35, 0)
    edge.addColorStop(0, color + '00')
    edge.addColorStop(1, color)
    return edge
  }
  c.lineWidth = 4
  c.strokeStyle = fade(snow ? '#fbffff' : '#a99962')
  c.stroke(bank)
  c.lineWidth = 1.9
  c.strokeStyle = fade(snow ? '#d9f5fe' : '#90d6c3')
  c.stroke(bank)
  c.fillStyle = fade(water)
  c.fill(bank)
  glow(c, -12, 0, 54, 13, snow ? '#679ac393' : '#0f718494')
  for (const [dx, dy] of [
    [-44, 15],
    [-41, 12],
    [-35, 11],
    [-19, 11],
    [21, 11],
    [32, 8],
    [35, 5],
  ]) {
    oval(c, dx, dy, 3, 1.8, '#69583e', -0.38)
    oval(c, dx, dy - 0.7, 2.7, 1.6, snow ? '#fffcfb' : '#cbb889', -0.38)
  }
  for (const [dx, dy] of [
    [-48, -6],
    [-40, 4],
    [-30, -1],
    [14, 9],
    [27, 5],
  ]) {
    line(c, '#d4ffffca', 1.2, dx, dy, dx + 6, dy - 0.4)
  }
  c.restore()
}

export function paintGatheringSite(c: Brush, p: Site, style: Landscape, art: GatheringArt) {
  const location = locationFor(p.id)
  if (!location) return false
  const frame = locationFrame(location, art.season)
  const sheet = art[frame.sheet] ?? art.sites
  if (!sheet) return false
  const index = art[frame.sheet] ? frame.index : locations[location].frame
  const [x, y] = sceneCenter(p, style)
  const { width, base } = landmarkLayout(location, p, style)
  const ground = art.season === 'winter' ? '#e5f7ffce' : style === 'ink' ? '#fff3c8b0' : '#e3cf7d63'
  glow(c, x, y + base - width * 0.28, width * 0.81, width * 0.5, ground)
  if (location === 'riverbank-forest') landing(c, x, y, style, art.season === 'winter')
  stampTile(c, sheet, index, x, y + base, width, location === 'riverbank-forest' ? 0.22 : 0.4)
  return true
}
