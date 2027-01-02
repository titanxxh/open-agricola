import { cottage, fence, glow, line, oval, randomSource, shadow, type Brush } from './drawing'
import { stampTile } from './atlas'
import { fishingCove } from './fishing'
import { paintGatheringSite } from './gathering'
import { paintPlace } from './places'
import { seasonGround, type SeasonArt } from './seasonal'
import { ashore } from './rivers'
import { betweenSites, expansionBoards, extensionEdge, roundArt, sceneCenter, type MapPlan, type Site } from './sites'
import { cropField, market, orchard, scatterStones, terrain } from './terrain'

export type MeadowArt = SeasonArt & {
  ground: HTMLImageElement
  main: HTMLImageElement
  rounds: HTMLImageElement
  side?: HTMLImageElement
}

type Crop = [number, number, number, number]
const patches = new WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>()

function softPatch(c: Brush, source: HTMLImageElement, sample: Crop, target: Crop) {
  const cache = patches.get(source) ?? new Map<string, HTMLCanvasElement>()
  const key = sample.join(',')
  const saved = cache.get(key)
  if (saved) {
    c.drawImage(saved, ...target)
    return
  }
  const [sx, sy, sw, sh] = sample
  const patch = document.createElement('canvas')
  patch.width = sw
  patch.height = sh
  const brush = patch.getContext('2d')
  if (!brush) return
  brush.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh)
  brush.globalCompositeOperation = 'destination-in'
  brush.scale(sw, sh)
  const edge = brush.createRadialGradient(0.5, 0.5, sw < 50 ? 0.41 : 0.28, 0.5, 0.5, 0.5)
  edge.addColorStop(0, '#000')
  edge.addColorStop(1, '#0000')
  brush.fillStyle = edge
  brush.fillRect(0, 0, 1, 1)
  cache.set(key, patch)
  patches.set(source, cache)
  c.drawImage(patch, ...target)
}

function drawRound(c: Brush, image: HTMLImageElement, id: string, w: number, y = 0) {
  const source = roundArt[id as keyof typeof roundArt]
  if (!source) return
  const [index, start, h] = source
  const height = (w * h) / 200
  c.drawImage(
    image,
    (index % 5) * 200,
    Math.floor(index / 5) * 200 + start,
    200,
    h,
    -w / 2,
    y - height / 2,
    w,
    height,
  )
}

function logs(c: Brush, x: number, y: number) {
  for (let i = 0; i < 6; i++) {
    const px = x + (i % 3) * 9 - 10 + Math.floor(i / 3) * 3
    const py = y - Math.floor(i / 3) * 6
    line(c, '#41280f', 8, px, py, px + 14, py - 8)
    line(c, '#a46332', 5.5, px, py - 1, px + 14, py - 9)
    oval(c, px, py, 3.5, 3.3, '#f3bd6b')
    oval(c, px, py, 2, 1.7, '#aa6737')
  }
}

function fieldScene(c: Brush, p: Site, art: MeadowArt) {
  if (paintGatheringSite(c, p, 'meadow', art) || paintPlace(c, p, 'meadow', art)) return
  const [x, y] = sceneCenter(p, 'meadow')
  const random = randomSource(Math.floor(p.seed * 9999))
  c.save()
  c.translate(x, y)
  const id = p.id
  if (p.round) {
    switch (id) {
      case 'house-redevelopment':
      case 'farm-redevelopment': {
        const stone = id === 'farm-redevelopment'
        cottage(c, -16, 14, 58, stone ? '#667789' : '#c15529')
        orchard(c, 27, 11, 16, random)
        drawRound(c, art.rounds, id, 112, 13)
        break
      }
      case 'major-improvement':
        drawRound(c, art.rounds, id, 134)
        cottage(c, 0, 16, 60, '#994125')
        break
      case 'urgent-wish-children':
        drawRound(c, art.rounds, id, 135)
        cottage(c, 24, 34, 44, '#aa5925')
        break
      case 'cultivation':
      case 'sheep-market':
      case 'fencing':
        drawRound(c, art.rounds, id, 108)
        break
      default:
        drawRound(c, art.rounds, id, 134)
    }
  } else {
    switch (id) {
      case 'farm-expansion':
      case 'house-building-56':
        if (id === 'house-building-56') {
          glow(c, 0, 12, 102, 90, '#edbf36')
          softPatch(c, art.main, [2, 0, 221, 182], [-48, -58, 155, 132])
        }
        cottage(c, 2, 15, 55, '#b05126')
        logs(c, 1, 34)
        break
      case 'meeting-place':
        market(c, 0, 0, 43, '#b94327')
        break
      case 'grain-seeds':
      case 'farm-supplies-6':
        cropField(c, 0, 3, id === 'grain-seeds' ? 45 : 84, 29, random)
        if (id === 'farm-supplies-6') {
          cottage(c, -12, 16, 44, '#ac5a24')
          fence(c, -37, 16, 3, 10)
        }
        break
      case 'lessons-56-variable':
      case 'lessons-56-2f':
        orchard(c, -50, 25, 17, random)
        fence(c, -29, 24, 6, 14)
        cottage(c, 4, 22, 56, id === 'lessons-56-variable' ? '#bc5625' : '#617682', true)
        break
      case 'hollow-56':
        glow(c, 0, 3, 64, 55, '#814d23bb')
        if (art.side) softPatch(c, art.side, [29, 490, 185, 186], [-54, -54, 112, 112])
        break
      case 'copse-56':
      case 'grove-56':
      case 'riverbank-forest-56':
        for (const [i, j] of [
          [-9, 6],
          [25, 6],
          [1, 25],
        ])
          orchard(c, i, j, 19, random)
        break
      case 'fishing':
        if (art.season !== 'winter') {
          c.scale(0.8, 0.79)
          fishingCove(c, 'meadow')
          for (let i = 0; i < 5; i++) {
            const x = 31 + i * 5
            line(c, '#56371b', 6, x, -7, x + 2, 6)
            line(c, i % 2 ? '#bc7e3c' : '#d19351', 4.4, x, -7, x + 2, 5)
            line(c, '#f1bc76', 1, x - 1, -7, x + 1, 4)
          }
          for (let i = 0; i < 5; i++) {
            const x = i * 4 - 28
            line(c, '#59712c', 1.8, x, -13, x - 4, -25 - (i % 3) * 3)
            oval(c, x - 4, -27 - (i % 3) * 3, 1.8, 4.5, '#8c451f', -0.2)
          }
          line(c, '#633612', 3.8, 38, -2, 13, -32)
          line(c, '#dda050', 1.6, 38, -3, 13, -33)
          line(c, '#313c54', 0.95, 13, -33, 7, -4)
          oval(c, 7, -6, 2.7, 4.5, '#fff')
          oval(c, 7, -8, 2.8, 2.7, '#e24117')
        }
        break
      case 'reed-bank':
        glow(c, -7, 4, 36, 25, '#3cbaadaa')
        break
      case 'resource-market':
      case 'resource-market-4':
      case 'resource-market-56':
      case 'moor-resource-market-12':
        market(c, 0, 0, p.height > 85 ? 63 : 45, '#267979')
        if (p.height > 85) scatterStones(c, [-31, 17], 13)
        break
      case 'animal-market-56':
        market(c, 0, -21, 76, '#bd3c24')
        fence(c, -44, 25, 7, 13, -0.5)
        break
      case 'corral-6':
        fence(c, -23, -7, 4, 11)
        fence(c, -21, 18, 3, 14)
        break
      case 'traveling-players':
      case 'traveling-players-56':
        if (id === 'traveling-players-56' && art.side)
          softPatch(c, art.side, [0, 797, 190, 201], [-100, -59, 125, 126])
        market(c, 0, 0, 54, '#be3e24')
        break
      case 'modest-wish-children-56':
        orchard(c, -22, 21, 21, random)
        cottage(c, 8, 21, 57, '#cb5b32')
        break
      case 'side-job-6':
        cottage(c, -10, 22, 54, '#b26640')
        logs(c, 24, 22)
        break
      case 'improvement-6':
        drawRound(c, art.rounds, 'major-improvement', 92)
        cottage(c, 7, 17, 52, '#955225')
        break
      case 'moor-infirmary':
        cottage(c, 0, 27, 89, '#8f4628', true)
        break
    }
  }
  c.restore()
}

export function paintMeadow(c: Brush, map: MapPlan, art: MeadowArt) {
  terrain(c, map, 'meadow', art.ground)
  const east = map.width - 830
  const west = extensionEdge(map)
  c.save()
  c.beginPath()
  c.rect(east, 0, 830, map.height)
  c.roundRect(east + 18, 561, 30, 41, 8)
  c.clip('evenodd')
  c.drawImage(art.main, east, 0, 830, (830 * art.main.height) / art.main.width)
  c.restore()
  if ((map.count === 3 || map.count === 4) && art.side) {
    const side = art.side
    c.drawImage(side, 0, 0, 156, (156 * side.height) / side.width)
  }
  const random = randomSource(165)
  const tree = (left: number, y: number, r: number) => {
    const x = ashore(map, left, y, r * 0.6)
    if (art.winter) {
      stampTile(c, art.winter, 1, x, y + r, 2.7 * r, 0.36, -6)
      return
    }
    if (art.side && map.count >= 5) {
      const index = random() > 0.5 ? 0 : 1
      const sample: Crop = index ? [96, 213, 48, 48] : [135, 143, 49, 49]
      shadow(c, x, y, 1.3 * r)
      softPatch(c, art.side, sample, [x - r * 1.37, y - r * 1.8, r * 2.74, r * 2.74])
    } else orchard(c, x, y, r, random)
  }
  if (map.count >= 5) {
    for (let i = 0; i < 93; i++) {
      const x = west - (10 + random() * 334)
      const y = 25 + random() * 752
      if (x < west - 285 && y < 510) continue
      if (map.sites.some((p) => Math.abs(p.x - x) < p.width * 0.51 && Math.abs(p.y - y) < p.height * 0.5))
        continue
      tree(x, y, 5 + random() * 8)
    }
    for (let i = 0; i < 17; i++) tree(west - 25 + random() * 27, i * 41 + 26, 9 + random() * 8)
  }
  if (map.count === 6) {
    for (let i = 0; i < 15; i++) tree(random() * 27, 32 + i * 42, 10 + random() * 9)
    fence(c, 24, 604, 6, 15, 1.4)
  }
  for (const { left, sites } of expansionBoards(map)) {
    for (let i = 0; i < 18; i++) {
      const x = left + random() * 116
      const y = 330 + random() * 475
      const r = 8 + random() * 10
      if (betweenSites(sites, y, r * 2)) tree(x, y, r)
    }
  }
  if (map.season) {
    c.save()
    c.globalAlpha = map.season === 'winter' ? 0.47 : 0.32
    seasonGround(c, map)
    c.restore()
  }
  for (const p of map.sites) fieldScene(c, p, art)
  c.save()
  c.translate(east, 0)
  cropField(c, 729, 542, 97, 58, random, false, !!art.winter)
  fence(c, 671, 588, 8, 14, -0.8)
  for (let i = 0; i < 10; i++) tree(665 + random() * 140, 656 + random() * 128, 9 + random() * 15)
  for (let i = 0; i < 7; i++) tree(800 + random() * 32, 327 + random() * 161, 12 + random() * 9)
  if (art.winter) stampTile(c, art.winter, 0, 731, 446, 79)
  else cottage(c, 731, 441, 92, '#ad5228')
  c.restore()
}
