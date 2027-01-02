import { fence, glow, line, oval, randomSource, type Brush } from './drawing'
import { moorRiver } from './rivers'
import { betweenSites, expansionBoards, extensionEdge, type MapPlan, sceneCenter, type Site } from './sites'
import { seasonTree, type SeasonArt } from './seasonal'
import { stampTile } from './atlas'
import { paintGatheringSite } from './gathering'
import { paintPlace } from './places'
import { cropField, scatterStones, terrain } from './terrain'

export type ValleyArt = SeasonArt & { buildings: HTMLImageElement; scenery: HTMLImageElement }

const buildings = {
  house: 0,
  pavilion: 1,
  school: 2,
  cottage: 3,
  sawmill: 4,
  stage: 5,
  forge: 6,
  frame: 7,
  mine: 8,
  crane: 9,
  bakery: 10,
  granary: 11,
  barn: 12,
  trade: 13,
  manor: 14,
  mill: 15,
}
const scenery = {
  oak: 0,
  pines: 1,
  poplar: 2,
  apple: 3,
  hedge: 4,
  roses: 5,
  wheat: 6,
  reeds: 7,
  cart: 8,
  pit: 9,
  pumpkin: 10,
  jetty: 11,
  well: 12,
  nest: 13,
  books: 14,
  market: 15,
}

type Item = keyof typeof buildings | keyof typeof scenery

function stamp(c: Brush, art: ValleyArt, name: Item, x: number, base: number, size: number) {
  if (seasonTree(c, art, name, x, base, size)) return
  const house = name in buildings
  const sheet = house ? (art.winter ?? art.buildings) : art.scenery
  const idx = house ? buildings[name as keyof typeof buildings] : scenery[name as keyof typeof scenery]
  stampTile(c, sheet, idx, x, base, size, name === 'poplar' ? 0.2 : 0.46, sheet === art.winter ? -6 : 0)
}

function paintFarm(c: Brush, p: Site, art: ValleyArt) {
  if (paintGatheringSite(c, p, 'valley', art) || paintPlace(c, p, 'valley', art)) return
  const [x, y] = sceneCenter(p, 'valley')
  const rng = randomSource(p.seed * 5000)
  c.save()
  c.translate(x, y)
  const put = (key: Item, a: number, b: number, size: number) => stamp(c, art, key, a, b, size)
  if (p.round && p.id && p.id !== 'cultivation') {
    glow(c, 2, 17, 86, 51, art.season === 'winter' ? '#97b1d150' : '#eece857d')
    put(rng() > 0.5 ? 'poplar' : 'pines', -45, 18, 59)
    put('hedge', 46, 32, 36)
    put('roses', -44, 41, 23)
  }
  switch (p.id) {
    case 'farm-expansion':
      put('frame', 1, 11, 67)
      put('cart', -1, 40, 46)
      break
    case 'meeting-place':
      put('well', 1, 27, 54)
      break
    case 'grain-seeds':
      put('wheat', 1, 26, 54)
      break
    case 'farmland':
      cropField(c, 0, 4, 46, 45, rng, false, !!art.winter)
      put('wheat', 14, 21, 27)
      break
    case 'lessons':
    case 'lessons-3':
    case 'lessons-4':
    case 'lessons-56-2f':
      put('poplar', -30, 21, 52)
      put('school', 3, 36, 75)
      put('books', -28, 37, 30)
      break
    case 'lessons-56-variable':
      put('oak', -17, 32, 79)
      put('books', 11, 41, 66)
      break
    case 'forest':
    case 'copse':
    case 'grove':
    case 'grove-56':
    case 'copse-56':
    case 'riverbank-forest-56': {
      const sign = p.id.startsWith('copse') ? 1 : -1
      const river = p.id === 'riverbank-forest-56'
      const single = p.id.startsWith('copse')
      if (!single) put('oak', 23 * sign, 12, 74)
      put(single ? 'oak' : 'pines', 0, 27, river ? 85 : 76)
      if (river) put('reeds', -36, 38, 45)
      else put('cart', 17 * sign, 36, 39)
      break
    }
    case 'hollow':
    case 'hollow-4':
    case 'hollow-56':
    case 'clay-pit':
      put('pit', 9, 32, 77)
      break
    case 'reed-bank':
      put('reeds', -17, 25, 73)
      put('reeds', 12, 32, 49)
      break
    case 'fishing':
      if (art.season !== 'winter') put('jetty', 23, 30, 79)
      break
    case 'traveling-players':
    case 'traveling-players-56':
      put('stage', -12, 31, 81)
      break
    case 'modest-wish-children-56':
      put('cottage', -9, 35, 81)
      put('nest', 26, 36, 37)
      break
    case 'resource-market':
    case 'resource-market-4':
    case 'resource-market-56':
      put('trade', 1, 26, 54)
      break
    case 'moor-resource-market-12':
      put('trade', -5, 33, 76)
      put('cart', 29, 31, 39)
      break
    case 'farm-supplies-6':
      put('granary', -7, 33, 66)
      put('wheat', 21, 36, 39)
      break
    case 'animal-market-56':
      put('market', 0, 33, 82)
      break
    case 'house-building-56':
      put('pines', -9, 11, 65)
      put('frame', 3, 30, 73)
      break
    case 'side-job-6':
      put('sawmill', 0, 36, 75)
      break
    case 'improvement-6':
      put('forge', 0, 36, 72)
      break
    case 'corral-6':
      put('barn', -2, 19, 52)
      fence(c, -25, 25, 4, 12, 0)
      break
    case 'sheep-market':
    case 'pig-market':
    case 'cattle-market':
      if (p.id === 'pig-market') {
        oval(c, 0, 11, 50, 20, '#8b613d')
        oval(c, -3, 9, 48, 18, '#b38c5e')
        put('oak', 32, 6, 62)
      }
      put(p.id === 'cattle-market' ? 'barn' : 'market', -6, 15, 76)
      put('wheat', 39, 19, 35)
      fence(c, -52, 38, 8, 13, -0.42)
      break
    case 'vegetable-seeds':
      cropField(c, 1, 13, 92, 53, rng, true, !!art.winter)
      put('pumpkin', -15, 39, 70)
      put('pumpkin', 29, 16, 40)
      break
    case 'cultivation':
      cropField(c, 0, 10, 92, 61, rng, true, !!art.winter)
      break
    case 'fencing':
      fence(c, -43, 13, 4, 7, -8)
      fence(c, -15, -19, 5, 13, 3.6)
      put('sawmill', -13, 11, 68)
      fence(c, 23, 40, 4, 7, -10)
      fence(c, -44, 17, 5, 13, 4.6)
      fence(c, 3, 24, 2, 12, -5)
      break
    case 'major-improvement':
      put('forge', 0, 42, 93)
      break
    case 'grain-utilization':
      put('bakery', -5, 42, 93)
      put('wheat', 35, 46, 47)
      break
    case 'house-redevelopment':
      put('house', 0, 40, 100)
      break
    case 'farm-redevelopment':
      put('manor', 0, 44, 105)
      fence(c, -49, 39, 3, 10, 1.8)
      break
    case 'wish-children':
      put('cottage', -4, 44, 103)
      put('roses', 35, 44, 34)
      break
    case 'urgent-wish-children':
      put('apple', -3, 36, 96)
      put('nest', 10, 51, 64)
      break
    case 'western-quarry':
    case 'eastern-quarry':
      put(p.id === 'western-quarry' ? 'mine' : 'crane', 0, 47, 109)
      scatterStones(c, [-43, 39], 9)
      break
    case 'moor-infirmary':
      put('poplar', -36, 28, 83)
      put('house', 5, 55, 107)
      put('roses', 33, 57, 41)
      line(c, '#fff3ca', 18, -16, 21, -16, 24)
      line(c, '#b62d21', 5, -16, 16, -16, 29)
      line(c, '#b62d21', 5, -22, 22, -10, 22)
      break
    case '':
      for (let i = 0; i < 3; i++) {
        const side = (p.round + i) % 2 ? -1 : 1
        const tree = (['pines', 'oak', 'poplar', 'apple'] as const)[(p.round + i) % 4]
        put(i ? 'hedge' : tree, side * (37 + rng() * 14), rng() * 82 - 28, 26 + rng() * 31)
      }
      put('roses', rng() * 80 - 40, 52, 26)
      break
  }
  c.restore()
}

type Plant = [Item, number, number, number]
const moorland: Plant[] = [
  ['pines', 104, 262, 62],
  ['oak', 34, 292, 74],
  ['poplar', 88, 344, 60],
  ['reeds', 28, 384, 44],
  ['pines', 30, 470, 70],
  ['oak', 96, 486, 78],
  ['reeds', 66, 528, 46],
  ['pines', 108, 586, 62],
  ['poplar', 30, 610, 64],
  ['oak', 70, 664, 82],
  ['hedge', 114, 682, 34],
  ['pines', 24, 752, 72],
  ['apple', 104, 772, 64],
]
const ditchside: Plant[] = [
  ['hedge', 24, 272, 30],
  ['reeds', 34, 700, 32],
  ['pines', 26, 772, 62],
  ['reeds', 116, 778, 36],
]
const streamside: Plant[] = [
  ['hedge', 24, 272, 30],
  ['pines', 20, 460, 48],
  ['reeds', 114, 496, 40],
  ['reeds', 24, 530, 34],
  ['pines', 26, 772, 62],
  ['reeds', 116, 778, 36],
]

export function paintValley(c: Brush, map: MapPlan, art: ValleyArt) {
  terrain(c, map, 'valley')
  const east = map.width - 830
  const rng = randomSource(2473)
  const west = extensionEdge(map)
  const put = (key: Item, x: number, y: number, w: number) => stamp(c, art, key, (x < 0 ? west : east) + x, y, w)
  const grove = (x: number, y: number, w: number, n: number) => {
    const trees: Item[] = ['oak', 'pines', 'poplar', 'pines', 'oak', 'poplar', 'apple']
    for (let i = 0; i < n; i++) {
      put(trees[Math.floor(rng() * trees.length)], x + (rng() - 0.5) * w, y + 12 * i, 25 + rng() * 42)
    }
  }
  grove(679, 333, 46, 4)
  grove(827, 350, 46, 8)
  grove(679, 496, 40, 7)
  grove(796, 626, 28, 5)
  grove(667, 691, 55, 9)
  c.save()
  c.globalAlpha = 0.8
  put('mill', 707, 400, 67)
  c.restore()
  put('hedge', 681, 404, 34)
  put('reeds', 735, 571, 44)
  put('reeds', 704, 676, 39)
  scatterStones(c, [749, 733], 8)
  put('reeds', 747, 753, 36)
  put('reeds', 803, 777, 42)
  put('pines', 446, 677, 78)
  put('reeds', 215, 404, 51)
  put('hedge', 185, 454, 28)
  put('reeds', 196, 493, 42)
  put('reeds', 365, 731, 54)
  put('hedge', 433, 771, 43)
  put('reeds', 257, 497, 47)
  put('poplar', 187, 439, 68)
  grove(202, 190, 44, 6)
  if (map.count >= 5) {
    grove(-160, 108, 42, 8)
    grove(-319, 198, 24, 6)
    grove(-14, 190, 27, 6)
    grove(-161, 484, 44, 7)
    grove(-22, 596, 41, 6)
    put('reeds', -202, 78, 52)
    put('reeds', -262, 258, 45)
    put('hedge', -229, 617, 39)
    put('oak', -38, 787, 78)
    put('hedge', -32, 538, 51)
    if (map.count === 6) {
      grove(-527, 42, 21, 12)
      grove(-527, 335, 18, 15)
      grove(-523, 723, 18, 9)
      grove(-486, 650, 52, 4)
      put('reeds', -366, 737, 52)
    }
  } else if (map.count >= 3) {
    grove(-135, 622, 24, 8)
    put('hedge', -51, 753, 44)
    grove(-112, 704, 42, 4)
    grove(-34, 614, 24, 5)
    grove(-46, 199, 29, 4)
    if (map.count === 3) grove(-80, 34, 105, 6)
  }
  for (const { left, sites, watered } of expansionBoards(map)) {
    if (moorRiver(map)) {
      for (let i = 0; i < 15; i++) {
        const size = 23 + rng() * 45
        stamp(c, art, i % 3 ? 'reeds' : 'pines', left + (i % 2 ? 22 : 105), 359 + i * 28, size)
      }
    } else
      for (const [key, x, y, size] of watered ? (map.count < 5 ? streamside : ditchside) : moorland)
        if (betweenSites(sites, y, size)) stamp(c, art, key, left + x, y, size)
  }
  for (let x = 8; x < map.width; x += 11 + rng() * 20) {
    stamp(c, art, rng() < 0.78 ? 'hedge' : 'roses', x, 10 + rng() * 9, 24 + rng() * 15)
    stamp(c, art, rng() < 0.74 ? 'hedge' : 'roses', x, 811 + rng() * 4, 32 + rng() * 23)
  }
  for (let i = 0; i < map.width / 4; i++) {
    const x = rng() * map.width,
      y = rng() * map.height
    if (x > east + 655 || (x > east + 166 && x < east + 415 && y > 366)) continue
    if (x > west && x < east && y > 196) continue
    if (map.count >= 5 && x > west - 510 && x < west - 174 && y > 22) continue
    if (map.sites.some((p) => Math.abs(p.x - x) < p.width / 2 && Math.abs(p.y - y) < p.height / 2)) continue
    if (art.winter && i % 4 !== 1) continue
    const key = i % 4 === 1 ? 'roses' : 'hedge'
    stamp(c, art, key, x, y, 12 + rng() * 15)
  }
  for (const p of map.sites) paintFarm(c, p, art)
}
