import { stampTile } from './atlas'
import { paintGatheringSite } from './gathering'
import { paintPlace } from './places'
import { glow, line, randomSource, type Brush } from './drawing'
import { seasonTree, type SeasonArt } from './seasonal'
import { moorRiver } from './rivers'
import { betweenSites, expansionBoards, extensionEdge, sceneCenter, type MapPlan, type Site } from './sites'
import { terrain } from './terrain'

export type InkArt = SeasonArt & {
  homesteads: HTMLImageElement
  actions: HTMLImageElement
  countryside: HTMLImageElement
}

type Scene = [sheet: keyof Omit<InkArt, keyof SeasonArt>, frame: number, size: number, offset?: number]
const illustrated: Record<string, Scene> = {
  'farm-expansion': ['homesteads', 0, 55],
  'meeting-place': ['countryside', 3, 57],
  'grain-seeds': ['countryside', 12, 50],
  farmland: ['homesteads', 1, 56],
  forest: ['homesteads', 15, 74, -7],
  'clay-pit': ['homesteads', 3, 69, -5],
  lessons: ['actions', 0, 69, -8],
  'reed-bank': ['countryside', 11, 64, -8],
  fishing: ['actions', 1, 71, -6],
  copse: ['actions', 3, 60],
  grove: ['countryside', 6, 72, -5],
  'resource-market': ['homesteads', 4, 52],
  'resource-market-4': ['homesteads', 4, 52],
  hollow: ['homesteads', 3, 73, -7],
  'hollow-4': ['homesteads', 3, 73, -7],
  'lessons-3': ['homesteads', 2, 68, -7],
  'lessons-4': ['homesteads', 2, 68, -7],
  'traveling-players': ['actions', 2, 60, -6],
  'lessons-56-2f': ['homesteads', 2, 66, -6],
  'copse-56': ['actions', 3, 68, -1],
  'riverbank-forest-56': ['countryside', 5, 86, -5],
  'grove-56': ['countryside', 6, 75, -8],
  'lessons-56-variable': ['actions', 4, 70, -7],
  'modest-wish-children-56': ['homesteads', 5, 75, -9],
  'animal-market-56': ['homesteads', 14, 90, -8],
  'resource-market-56': ['homesteads', 4, 52],
  'hollow-56': ['homesteads', 3, 73, -9],
  'house-building-56': ['homesteads', 0, 63],
  'traveling-players-56': ['actions', 5, 60, -6],
  'farm-supplies-6': ['countryside', 4, 74, -5],
  'corral-6': ['homesteads', 9, 55],
  'side-job-6': ['homesteads', 7, 74, -7],
  'improvement-6': ['homesteads', 8, 69, -7],
  'moor-infirmary': ['countryside', 0, 107, -10],
  'moor-resource-market-12': ['homesteads', 4, 67, -10],
  fencing: ['homesteads', 9, 106, -5],
  'grain-utilization': ['homesteads', 12, 100, -8],
  'major-improvement': ['actions', 6, 70, 4],
  'sheep-market': ['homesteads', 14, 82, -19],
  'pig-market': ['homesteads', 9, 84, -18],
  'cattle-market': ['countryside', 2, 92, -17],
  'western-quarry': ['countryside', 15, 104, -8],
  'eastern-quarry': ['actions', 7, 109, -3],
  'vegetable-seeds': ['countryside', 13, 100, -7],
  'wish-children': ['actions', 8, 68, 4],
  'urgent-wish-children': ['actions', 9, 109, -3],
  cultivation: ['actions', 10, 72, 5],
  'house-redevelopment': ['homesteads', 0, 94, -13],
  'farm-redevelopment': ['homesteads', 13, 91, -13],
}

const snowScenes: Record<string, number> = {
  'farm-expansion': 7,
  'house-building-56': 7,
  'lessons-56-2f': 2,
  'lessons-3': 2,
  'lessons-4': 2,
  'house-redevelopment': 7,
  'farm-redevelopment': 14,
  'farm-supplies-6': 11,
  'resource-market-56': 13,
  'resource-market-4': 13,
  'resource-market': 13,
  'moor-resource-market-12': 13,
}
const plants: Record<number, string> = {
  2: 'cottage',
  5: 'apple',
  6: 'oak',
  7: 'poplar',
  8: 'hedge',
  11: 'reeds',
  12: 'wheat',
}
function country(c: Brush, art: InkArt, i: number, x: number, base: number, size: number) {
  if (!seasonTree(c, art, plants[i], x, base, size)) stampTile(c, art.countryside, i, x, base, size, 0.44, 6)
}

function vignette(c: Brush, p: Site, art: InkArt) {
  if (paintGatheringSite(c, p, 'ink', art) || paintPlace(c, p, 'ink', art)) return
  const [x, y] = sceneCenter(p, 'ink')
  if (!p.id) {
    const side = p.round % 2 ? 1 : -1
    country(c, art, [5, 6, 7, 8, 9, 11][p.round % 6], x + 42 * side, y + 33, 35 + p.seed * 28)
    country(c, art, p.round % 3 === 1 ? 14 : 8, x - side * 31, y + 55, 51)
    return
  }
  if (p.id === 'fishing' && art.season === 'winter') return
  const scene = illustrated[p.id]
  if (!scene) return
  const [key, index, size, dy = 0] = scene
  const cx = p.id.endsWith('-quarry') ? x - 7 : p.id === 'fishing' ? x + 17 : x
  const base = y + size * 0.48 + dy
  glow(c, cx, y, size * 0.86, size * 0.7, '#fff2bdba')
  if (p.round) {
    const n = (index * 3 + 1) % 5
    country(c, art, [7, 5, 6, 7, 8][n], x + 43, y + 16, 55)
    country(c, art, n % 2 ? 8 : 9, x - 49, y + 37, 48)
  }
  const snowFrame = snowScenes[p.id]
  if (art.winter && snowFrame !== undefined) stampTile(c, art.winter, snowFrame, cx, base, size, 0.44, -6)
  else if (key === 'countryside') country(c, art, index, cx, base, size)
  else if (art.season === 'winter' && (p.id === 'forest' || p.id.startsWith('copse')) && art.seasons)
    stampTile(c, art.seasons, 0, cx, base, size)
  else {
    c.save()
    if (p.id === 'major-improvement' || p.id === 'wish-children' || p.id === 'cultivation') c.globalAlpha *= 0.89
    stampTile(c, art[key], index, cx, base, size, 0.44)
    c.restore()
  }
}

type Plant = [frame: number, x: number, y: number, size: number]
const moorland: Plant[] = [
  [7, 104, 262, 62],
  [6, 36, 300, 78],
  [11, 96, 352, 50],
  [7, 28, 418, 68],
  [6, 96, 470, 84],
  [11, 40, 520, 52],
  [7, 106, 588, 64],
  [6, 40, 640, 86],
  [11, 110, 692, 48],
  [7, 28, 756, 66],
  [6, 104, 776, 74],
]
const ditchside: Plant[] = [
  [8, 24, 272, 32],
  [11, 34, 700, 34],
  [7, 26, 772, 62],
  [11, 116, 776, 40],
]
const streamside: Plant[] = [
  [8, 24, 272, 32],
  [7, 20, 460, 50],
  [11, 114, 496, 42],
  [11, 24, 530, 36],
  [7, 26, 772, 62],
  [11, 116, 776, 40],
]

export function paintInk(c: Brush, map: MapPlan, art: InkArt) {
  terrain(c, map, 'ink')
  const rng = randomSource(719)
  const east = map.width - 830
  const west = extensionEdge(map)
  const put = (i: number, x: number, base: number, size: number) => country(c, art, i, (x < 0 ? west : east) + x, base, size)
  for (let i = 0; i < map.width * 0.42; i++) {
    const x = rng() * map.width
    const y = rng() * map.height
    if (x > east + 655 || (x > east + 147 && x < east + 312 && y > 330)) continue
    for (let j = 0; j < 4; j++) {
      const u = x + j * 3
      line(
        c,
        map.season === 'winter' ? '#67859e45' : '#4a4b2480',
        1,
        u,
        y,
        u + rng() * 8 - 2,
        y - 2 - 4 * rng(),
      )
    }
  }
  put(6, 209, 244, 89)
  put(9, 221, 270, 75)
  put(11, 194, 437, 47)
  put(11, 262, 498, 43)
  put(5, 667, 365, 82)
  c.save()
  c.globalAlpha = 0.78
  if (art.winter) stampTile(c, art.winter, 15, east + 705, 400, 67)
  else stampTile(c, art.actions, 11, east + 697, 400, 67)
  c.restore()
  put(14, 682, 419, 52)
  put(7, 823, 444, 121)
  put(6, 663, 557, 69)
  put(11, 693, 552, 47)
  put(10, 716, 658, 100)
  put(6, 796, 614, 60)
  put(11, 721, 713, 65)
  put(7, 675, 744, 65)
  put(8, 685, 773, 74)
  put(11, 798, 749, 46)
  put(11, 358, 741, 51)
  put(8, 437, 769, 49)
  put(9, 437, 667, 53)
  if (map.count >= 5) {
    put(10, -304, 309, 69)
    put(5, -168, 198, 93)
    put(11, -248, 261, 46)
    put(7, -22, 279, 89)
    put(6, -11, 496, 85)
    put(11, -212, 99, 36)
    put(8, -237, 609, 40)
    put(6, -38, 742, 85)
    put(7, -111, 684, 59)
    put(9, -172, 584, 42)
    if (map.count === 6) {
      put(7, -519, 147, 83)
      put(5, -531, 378, 89)
      put(14, -494, 619, 86)
      put(6, -467, 690, 63)
      put(8, -499, 731, 51)
      put(11, -369, 680, 58)
    }
  } else if (map.count >= 3) {
    put(7, -27, 231, 76)
    put(6, -99, 696, 59)
    put(8, -60, 747, 44)
    put(14, -108, 780, 107)
    if (map.count === 3) put(6, -83, 108, 87)
  }
  for (const { left, sites, watered } of expansionBoards(map)) {
    if (moorRiver(map)) {
      for (let i = 0; i < 13; i++) {
        const size = 28 + rng() * 50
        country(c, art, i % 3 === 0 ? 11 : 7, left + (i % 2 ? 28 : 112), 353 + i * 36, size)
      }
    } else
      for (const [plant, x, y, size] of watered ? (map.count < 5 ? streamside : ditchside) : moorland)
        if (betweenSites(sites, y, size)) country(c, art, plant, left + x, y, size)
  }
  for (let x = 0; x <= map.width; x += 27 + rng() * 27) {
    country(c, art, 8, x, 14 + 8 * rng(), 45 + rng() * 24)
    country(c, art, 8, x, 818 + 4 * rng(), 55 + rng() * 23)
  }
  for (const p of map.sites) vignette(c, p, art)
}
