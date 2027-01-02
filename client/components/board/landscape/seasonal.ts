import type { SeasonId } from '../../../../shared/seasons/types'
import { stampTile } from './atlas'
import type { GatheringArt } from './gathering'
import { cos, glow, line, oval, randomSource, sin, type Brush } from './drawing'
import { moorRiver } from './rivers'
import { extensionEdge, type Landscape, type MapPlan } from './sites'

export type SeasonArt = GatheringArt & {
  seasons?: HTMLImageElement
  winter?: HTMLImageElement
  places?: HTMLImageElement
  meal?: HTMLImageElement
  cultivation?: HTMLImageElement
  waterworks?: HTMLImageElement
  infirmary?: HTMLImageElement
}
const foliage: Record<SeasonId, Record<string, number>> = {
  winter: { oak: 3, apple: 3, pines: 0, poplar: 0, cottage: 1, jetty: 2 },
  spring: { oak: 6, apple: 4, roses: 7, poplar: 4 },
  summer: { oak: 8, roses: 10, wheat: 11 },
  autumn: { oak: 12, apple: 12, poplar: 14, roses: 15, cart: 13, hedge: 15 },
}
export function seasonTree(c: Brush, art: SeasonArt, key: string, x: number, y: number, size: number) {
  if (art.winter && (key === 'hedge' || key === 'roses' || key === 'reeds')) {
    stampTile(c, art.winter, key === 'reeds' ? 3 : 1, x, y, size, 0.32, -6)
    return true
  }
  if (!art.seasons || !art.season) return false
  const frame = foliage[art.season][key]
  if (frame === undefined) return false
  stampTile(c, art.seasons, frame, x, y, size)
  return true
}

const tint = {
  winter: ['#e5f4fff2', '#aac9de88', '#ffffffef', '#87b4d44d', '#fbfaffb5'],
  spring: ['#9ede9148', '#ecffc5a1', '#bcf7917d', '#58ad776e', '#ffdee079'],
  summer: ['#ebd1541c', '#ffe1949b', '#ede96373', '#7fad3654', '#c4da6352'],
  autumn: ['#dfa1448c', '#e48b3b8e', '#f8cf7583', '#a0633640', '#ffe0a15b'],
}
export function seasonGround(c: Brush, map: MapPlan) {
  if (!map.season) return
  const { season, width, height } = map
  const [base, ...washes] = tint[season]
  const random = randomSource(6245)
  c.fillStyle = base
  c.fillRect(0, 0, width, height)
  for (let i = 0; i < width * 0.34; i++) {
    const r = random() * 120 + 20
    glow(c, random() * width, random() * height, r, r * (0.25 + random() * 0.53), washes[i % 4])
  }
  for (let i = 0; i < width * 1.6; i++) {
    const x = random() * width,
      y = random() * height
    if (season === 'winter') {
      const w = 1 + random() * 4
      oval(c, x, y, w, 1, '#7094b338', -0.17)
      oval(c, x, y - 1, w, 1, '#ffffffa8', -0.17)
    } else {
      const color =
        season === 'autumn'
          ? ['#a0432484', '#ffb330b8']
          : season === 'spring'
            ? ['#fff7f19a', '#f8a0acb1']
            : ['#fff9c9aa', '#fdd02b97']
      oval(c, x, y, 1 + random() * 1.8, 1, color[i % 2], i * 0.25)
    }
  }
}

export function dressBoard(c: Brush, map: MapPlan, style: Landscape, seasons?: HTMLImageElement) {
  if (!map.season) return
  const { season, width, height } = map
  const random = randomSource(7520)
  if (season === 'winter') {
    for (let i = 0; i < width * 0.58; i++) {
      const x = random() * width,
        y = random() * height
      if ((x > width - 830 + 148 && x < width - 830 + 305 && y > 335) || (x > width - 200 && y > 283))
        continue
      if (
        map.sites.some(
          (p) => p.id && Math.abs(p.x - x) < p.width * 0.49 && Math.abs(p.y - y) < p.height * 0.45,
        )
      )
        continue
      const r = 6 + random() * 29
      glow(c, x, y, r, r * 0.47, '#f5fbffe3')
    }
  }
  if (!seasons) return
  const east = width - 830
  const frames = {
    winter: [0, 3, 1, 0],
    spring: [4, 7, 6, 5],
    summer: [8, 10, 11, 9],
    autumn: [14, 15, 12, 13],
  }[season]
  const put = (n: number, x: number, y: number, size: number) =>
    stampTile(c, seasons, frames[n], (x < 0 ? extensionEdge(map) : east) + x, y, size)
  if (style === 'meadow') {
    put(0, 179, 242, 76)
    put(1, 308, 507, 49)
    put(2, 799, 742, 97)
    if (map.count >= 3) put(0, -56, 691, 88)
    if (map.count >= 5) put(0, -159, 151, 67)
  }
  put(0, 817, 489, 85)
  put(1, 666, 588, 60)
  put(3, 702, 762, season === 'winter' ? 98 : 81)
  if (map.count >= 5) {
    put(1, -24, 256, 60)
    put(3, -113, 670, 71)
  }
  if (moorRiver(map)) stampTile(c, seasons, frames[0], 49, 756, 95)
}

export function drift(c: Brush, season: SeasonId, width: number, height: number, t: number, density = 1) {
  const snow = season === 'winter',
    leaf = season === 'autumn',
    summer = season === 'summer'
  const n = Math.round((density * width * height) / (snow ? 3550 : 13000))
  for (let i = 0; i < n; i++) {
    const phase = i * 26.37
    const speed = (snow ? 16 : summer ? 4 : 12) + (i % 7) * 1.76
    const x = ((i * 147.831 + t * 4.7) % (width + 96)) - 48 + 14 * sin(phase + t * 0.72)
    const y = ((i * 77.781 + t * speed) % (height + 16)) - 8
    const r = 1.1 + (i % 5) * 0.28
    if (snow) {
      oval(c, x, y, r, r, '#ffffffbf')
      if (i % 3 === 0) line(c, '#efffff84', 1, x - 2, y - 1, x + 2, y + 1)
    } else if (summer) {
      const k = 1 + sin(phase + t * 1.9)
      oval(c, x, y, 2 + k, 2 + k, '#ffee8a45')
      oval(c, x, y, 0.5 + k * 0.6, 0.5 + k * 0.6, '#ffffd9dc')
    } else {
      const angle = t * 1.6 + phase
      oval(
        c,
        x,
        y,
        r * (leaf ? 2.4 : 1.9),
        0.8 + Math.abs(cos(angle)),
        leaf ? (i % 2 ? '#c05524d1' : '#ffb02eda') : '#ffecefe6',
        angle,
      )
      if (leaf) line(c, '#86321e9c', 0.87, x, y, x + cos(angle) * r * 3, y + sin(angle) * r * 3)
    }
  }
}
