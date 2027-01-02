import { stampTile } from './atlas'
import { glow, line, path, shadow, type Brush } from './drawing'
import type { SeasonArt } from './seasonal'
import { isAcross, isTall, sceneCenter, type Landscape, type Site } from './sites'
import { handover } from './meal'

const places = {
  'resource-market-56': { frame: 0, width: 54, base: 26 },
  'resource-trade-6': { frame: 1, width: 55, base: 26 },
  'resource-market': { frame: 2, width: 52, base: 26 },
  'resource-market-4': { frame: 3, width: 54, base: 23 },
  'moor-resource-market-12': { frame: 3, width: 72, base: 21 },
  'lessons-3': { frame: 4, width: 54, base: 10 },
  'lessons-4': { frame: 5, width: 60, base: 12 },
  'improvement-6': { frame: 6, width: 67, base: 19 },
  'modest-wish-children-56': { frame: 7, width: 63, base: 23 },
  'farm-expansion': { frame: 8, width: 67, base: 27 },
  'animal-market-56': { frame: 9, width: 91, base: 24 },
  'corral-6': { frame: 10, width: 57, base: 27 },
  'side-job-6': { frame: 11, width: 71, base: 21 },
  'pig-market': { frame: 12, width: 97, base: 36 },
  farmland: { frame: 13, width: 56, base: 28 },
  'house-redevelopment': { frame: 14, width: 96, base: 34 },
  'traveling-players': { frame: 15, width: 60, base: 18 },
} as const

const waterworks = {
  irrigation: { frame: 0, width: 102, x: 0, base: 30 },
  'fruit-seeds': { frame: 1, width: 62, x: -3, base: 23 },
  'fruit-utilization': { frame: 2, width: 88, x: 0, base: 28 },
  trenching: { frame: 3, width: 82, x: 0, base: 32 },
} as const

type Place = keyof typeof places
const editions: Partial<Record<string, Place>> = {
  'lessons-56-2f': 'lessons-3',
  'lessons-56-variable': 'lessons-4',
  'traveling-players-56': 'traveling-players',
}

export function placeFor(id: string) {
  if (Object.hasOwn(places, id)) return places[id as Place]
  const key = Object.hasOwn(editions, id) && editions[id]
  return key ? places[key] : undefined
}

function tradeChest(c: Brush, x: number, y: number) {
  shadow(c, x, y + 18, 22)
  for (const side of [-1, 1]) {
    line(c, '#5e3820', 12, x + side * 16, y + 5, x + side * 17, y + 15)
    line(c, side < 0 ? '#bf5836' : '#aaa7a1', 9, x + side * 16, y + 5, x + side * 17, y + 15)
  }
  line(c, '#52341d', 17, x - 14, y + 11, x + 14, y + 11)
  line(c, '#c38344', 13, x - 13, y + 11, x + 13, y + 11)
  line(c, '#8e5123', 2, x - 13, y + 11, x + 13, y + 11)
  line(c, '#ffda70', 4, x, y + 6, x, y + 12)
}

function ditch(c: Brush, x: number, y: number, snow: boolean, digging: boolean) {
  const channel = 'M-46 13C-24 3-14 24 8 14S34-2 47 5'
  glow(c, x, y + 6, 62, 40, snow ? '#e8f5ffad' : '#f6db8861')
  c.save()
  c.translate(x, y)
  c.lineCap = 'round'
  path(c, channel, null, snow ? '#c9d6df' : '#6b4524', 25)
  path(c, channel, null, snow ? '#eef6fb' : '#a9793f', 20)
  path(c, channel, null, '#2f6d9b', 13)
  path(c, channel, null, snow ? '#bfe2f2' : '#58b0d6', 9)
  path(c, 'M-37 9C-23 6-15 21 3 14M19 7C27 2 34 0 41 3', null, '#e4f7ffcc', 1.6)
  if (digging) {
    line(c, '#5e3820', 5, 21, -27, 9, 3)
    line(c, '#c38344', 2.6, 21, -27, 9, 3)
    line(c, '#5e3820', 5, 15, -29, 27, -25)
    path(c, 'M5 1 15 5 9 17Q1 13 5 1Z', '#aab4bb', '#56616a', 1.5)
  } else {
    for (const post of [-9, 13]) line(c, '#5e3820', 5, post, -15, post, 24)
    line(c, '#5e3820', 9, -11, -6, 15, -6)
    line(c, '#c38344', 6, -11, -6, 15, -6)
    line(c, '#dca567', 6, 2, -17, 2, 9)
  }
  c.restore()
}

function fruitTree(c: Brush, x: number, y: number, size: number, snow: boolean) {
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  shadow(c, 0, 27, 22)
  path(c, 'M-4 26Q-1 12-3 2H4Q2 14 6 26Z', '#8a5a2e', '#5e3820', 1.6)
  path(c, 'M-24 0C-31-13-20-25-10-23-5-33 12-32 15-23 27-22 30-7 21 1 15 9 5 5 0 6-8 10-20 8-24 0Z',
    snow ? '#dfeaf0' : '#5f9a3c', snow ? '#8ea6b5' : '#3d6a27', 2)
  path(c, 'M-18-6C-19-15-10-19-4-17M4-22C11-24 17-19 17-13', null, snow ? '#ffffffcc' : '#9ac866', 2.4)
  for (const [left, top] of [[-13, -5], [-2, -12], [9, -4], [15, -14], [-6, 1]] as const) {
    path(c, `M${left} ${top}a3.4 3.4 0 1 0 .1 0Z`, '#d8432e', '#8d2317', 1)
  }
  c.restore()
}

function ciderJug(c: Brush, x: number, y: number) {
  c.save()
  c.translate(x, y)
  shadow(c, 0, 13, 12)
  path(c, 'M6-3C16-4 16 9 6 8', null, '#5e3820', 3)
  path(c, 'M-7-9H6L8 11Q0 15-9 11Z', '#d99a3a', '#6b4115', 1.6)
  path(c, 'M-8-9Q0-14 7-9 0-5-8-9Z', '#fff2cf', '#6b4115', 1.2)
  c.restore()
}

function fruitBasket(c: Brush, x: number, y: number) {
  c.save()
  c.translate(x, y)
  shadow(c, 0, 17, 24)
  for (const [left, top] of [[-13, -7], [-3, -11], [8, -8], [-8, -1], [3, -2], [13, -1]] as const) {
    path(c, `M${left} ${top - 5}a5.6 5.6 0 1 0 .1 0Z`, '#d8432e', '#8d2317', 1.2)
  }
  path(c, 'M-22 1H22L16 18Q0 23-16 18Z', '#c38344', '#5e3820', 2)
  path(c, 'M-20 7H20M-18 13H18M-8 2-6 19M8 2 6 19', null, '#8e5123', 1.4)
  c.restore()
}

export function paintPlace(c: Brush, p: Site, style: Landscape, art: SeasonArt) {
  const snow = art.season === 'winter'
  if (p.id === 'day-laborer') {
    const [x, y] = sceneCenter(p, style)
    c.save()
    c.translate(x, y)
    handover(c, style, snow, art.meal)
    c.restore()
    return true
  }
  if (p.id === 'cultivation' && art.cultivation) {
    const [x, y] = sceneCenter(p, style)
    const cell = art.cultivation.naturalWidth / 2
    shadow(c, x, y + 45, 48)
    c.drawImage(art.cultivation, snow ? cell : 0, 0, cell, cell, x - 57, y - 54, 114, 114)
    return true
  }
  if (art.infirmary && isTall(p)) {
    const cell = art.infirmary.naturalWidth / 2
    shadow(c, p.x, p.top + 594, 70)
    c.drawImage(art.infirmary, snow ? cell : 0, 0, cell, art.infirmary.naturalHeight, p.x - 80, p.top - 24, 160, 640)
    return true
  }
  if (art.waterworks && Object.hasOwn(waterworks, p.id)) {
    const work = waterworks[p.id as keyof typeof waterworks]
    const [x, center] = sceneCenter(p, 'meadow')
    const y = center - (style === 'meadow' || isAcross(p) ? 0 : 22)
    glow(c, x, y + 6, work.width * 0.52, 40, snow ? '#e8f5ffad' : '#f6db8861')
    stampTile(c, art.waterworks, work.frame + (snow ? 4 : 0), x + work.x, y + work.base, work.width, 0)
    return true
  }
  if (p.id === 'irrigation' || p.id === 'trenching') {
    const [x, y] = sceneCenter(p, style)
    ditch(c, x, y, snow, p.id === 'trenching')
    return true
  }
  if (p.id === 'fruit-seeds' || p.id === 'fruit-utilization') {
    const [x, y] = sceneCenter(p, style)
    glow(c, x, y + 4, 58, 40, snow ? '#e8f5ffad' : '#f6db8861')
    if (p.id === 'fruit-seeds') {
      fruitBasket(c, x - 14, y)
      ciderJug(c, x + 24, y + 2)
    } else {
      fruitTree(c, x - 14, y - 4, 1, snow)
      ciderJug(c, x + 26, y + 10)
    }
    return true
  }
  const place = placeFor(p.id)
  if (!place || (style === 'meadow' && p.round)) return false
  const [x, y] = sceneCenter(p, style)
  if (!art.places) {
    if (p.id !== 'resource-trade-6') return false
    tradeChest(c, x, y)
    return true
  }

  const upright = style === 'meadow' && p.height > 80 && p.width > 100 && place.base < 26
  const width = upright ? place.width * 0.82 : place.width
  const size = snow ? width * (style === 'valley' ? 1.18 : 1.09) : width
  const base = upright ? 23 : place.base
  const inset = snow ? size * ((place.frame < 8 ? 0.04 : 0.09) - (style === 'ink' ? 0.04 : 0)) : 0
  glow(c, x, y + base - size * 0.4, size * 0.74, size * 0.58, snow ? '#e8f5ffad' : '#f6db8861')
  stampTile(c, art.places, place.frame, x, y + base, size, 0.41, style === 'ink' && !snow ? 12 : 0, inset)
  return true
}
