import { cos, line, oval, randomSource, sin, type Brush, type Point } from './drawing'
import { moorRiver } from './rivers'
import { expansionBoards, isTall, type MapPlan } from './sites'

type Section = { x: number; y: number; dx: number; dy: number; distance: number; width: number }

function bend(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

function course(points: Point[], radius: number, path: boolean, random: () => number) {
  const sections: Section[] = []
  let [x, y] = points[0]
  let distance = 0
  for (let i = 1; i < points.length; i++) {
    const b = points[i - 1],
      c = points[i]
    const a = points[i - 2] ?? b,
      d = points[i + 1] ?? c
    const samples = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 3)
    for (let n = 1; n <= samples; n++) {
      const u = bend(a[0], b[0], c[0], d[0], n / samples)
      const v = bend(a[1], b[1], c[1], d[1], n / samples)
      const step = Math.hypot(u - x, v - y)
      if (step < 0.01) continue
      const dx = (y - v) / step,
        dy = (u - x) / step
      distance += step
      const rough = sin(distance * 0.081) * 0.1 + sin(distance * 0.028) * 0.16
      const width = radius * (1 + rough * (path ? 1 : 0.62)) + (random() - 0.5) * (path ? 2.1 : 1.5)
      sections.push({ x: (x + u) / 2, y: (y + v) / 2, dx, dy, distance, width })
      x = u
      y = v
    }
  }
  if (path)
    for (const s of sections) s.width *= Math.min(1, Math.min(s.distance, distance - s.distance) / 30) ** 0.48
  return sections
}

function wash(c: Brush, points: Section[], scale: number, color: string) {
  c.beginPath()
  for (const s of points) c.lineTo(s.x + s.dx * s.width * scale, s.y + s.dy * s.width * scale)
  for (let i = points.length - 1; i >= 0; i--) {
    const s = points[i]
    c.lineTo(s.x - s.dx * s.width * scale, s.y - s.dy * s.width * scale)
  }
  c.fillStyle = color
  c.fill()
}

function footpath(c: Brush, points: Point[], snow: boolean, size: number) {
  const random = randomSource(Math.abs(points[0][0] * 181 + points[0][1]))
  const steps = course(points, size * 4.8, true, random)
  wash(c, steps, 2, snow ? '#788da112' : '#ac7d3614')
  wash(c, steps, 1.45, snow ? '#a1adba35' : '#daae6e39')
  wash(c, steps, 1, snow ? '#b5b9bc65' : '#e1b47770')
  wash(c, steps, 0.72, snow ? '#f6f1e14d' : '#f2d19355')
  for (const s of steps) {
    const offset = (random() - 0.5) * s.width * 2.8
    const x = s.x + offset * s.dx,
      y = s.y + offset * s.dy
    if (random() < 0.47) {
      const w = random() * 2.3 + 0.5
      oval(c, x, y, w, w * 0.55, random() > 0.65 ? '#513c1929' : '#fff8d96e')
    }
    if (random() < 0.3 && !snow) {
      const x1 = x + s.dx * 5,
        y1 = y + s.dy * 5
      line(c, '#46632e6c', 1, x1, y1, x1 + 1.1, y1 - random() * 3)
      line(c, '#546f2e70', 1, x1, y1, x1 - 1.4, y1 - 2)
    }
  }
}

export function paths(c: Brush, map: MapPlan, meadow: boolean) {
  const { count, rail, width } = map
  const lane = (points: Point[], k = 1) => footpath(c, points, map.season === 'winter', k)
  const trail = (points: Point[], k = 1, crossing: [moor: number, irrigation: number] = [0, 0]) => {
    const course = points.map(([x, y]): Point => [x < 0 ? x - rail : x, y])
    const arrival = points.findIndex(([x]) => x >= 0)
    const boards = expansionBoards(map).map(({ left, watered }): Point => [left + 898 - width, crossing[watered ? 1 : 0]])
    if (arrival > 0) course.splice(arrival, 0, ...boards)
    lane(course, k)
  }
  if (!meadow) {
    lane([
      [56, 163],
      [109, 186],
      [165, 179],
      [218, 152],
      [268, 148],
      [345, 101],
      [394, 80],
    ])
    lane(
      [
        [235, 151],
        [282, 155],
        [360, 204],
        [394, 237],
      ],
      0.65,
    )
    lane(
      [
        [547, 223],
        [594, 207],
        [649, 152],
        [693, 101],
        [732, 84],
      ],
      0.78,
    )
    lane(
      [
        [566, 378],
        [620, 334],
        [638, 277],
        [674, 244],
        [725, 226],
      ],
      0.68,
    )
    lane([
      [562, 382],
      [627, 433],
      [696, 456],
      [761, 447],
      [812, 437],
      [864, 401],
    ])
    lane(
      [
        [245, 338],
        [291, 322],
        [319, 279],
        [382, 237],
      ],
      0.73,
    )
    lane(
      [
        [58, 442],
        [117, 411],
        [149, 353],
        [135, 290],
        [162, 257],
      ],
      0.69,
    )
    lane([
      [70, 445],
      [125, 490],
      [151, 552],
      [182, 593],
      [216, 611],
      [260, 610],
      [307, 605],
      [351, 577],
      [400, 518],
    ])
    lane(
      [
        [170, 582],
        [149, 606],
        [91, 640],
        [75, 679],
      ],
      0.8,
    )
    lane(
      [
        [235, 697],
        [239, 663],
        [213, 631],
        [188, 598],
      ],
      0.66,
    )
    lane([
      [552, 532],
      [609, 574],
      [670, 616],
      [719, 627],
      [780, 637],
      [859, 691],
    ])
    lane(
      [
        [565, 694],
        [610, 643],
        [646, 620],
        [689, 620],
      ],
      0.78,
    )
  } else {
    lane(
      [
        [-62, 598],
        [42, 611],
        [143, 604],
        [211, 616],
        [307, 611],
        [381, 599],
      ],
      0.76,
    )
    lane(
      [
        [640, 598],
        [728, 622],
        [783, 603],
        [844, 591],
      ],
      0.84,
    )
  }
  if (count >= 5) {
    trail([
      [-452, 299],
      [-393, 276],
      [-345, 275],
      [-305, 285],
      [-264, 296],
      [-210, 268],
      [-208, 212],
    ])
    trail(
      [
        [-273, 55],
        [-315, 107],
        [-340, 159],
        [-385, 188],
        [-450, 181],
      ],
      0.85,
    )
    trail([
      [-439, 411],
      [-395, 420],
      [-350, 411],
      [-299, 399],
      [-213, 372],
      [-155, 368],
      [-91, 337],
    ])
    trail(
      [
        [-283, 349],
        [-288, 378],
        [-307, 403],
      ],
      0.72,
    )
    trail(
      [
        [-178, 371],
        [-193, 425],
        [-230, 480],
        [-271, 491],
      ],
      0.8,
    )
    trail(
      [
        [-300, 723],
        [-249, 689],
        [-208, 623],
        [-175, 545],
        [-130, 462],
      ],
      0.79,
    )
    trail(
      [
        [-240, 679],
        [-185, 670],
        [-112, 691],
        [-49, 718],
        [29, 712],
        [74, 684],
      ],
      0.65,
      [720, 722],
    )
    trail(
      [
        [-90, 345],
        [-23, 384],
        [11, 391],
        [77, 445],
      ],
      0.86,
      [396, 415],
    )
    trail(
      [
        [-81, 188],
        [-28, 154],
        [17, 149],
        [65, 171],
      ],
      0.71,
      [205, 243],
    )
    if (count === 6)
      trail([
        [-494, 532],
        [-466, 575],
        [-443, 618],
        [-404, 642],
        [-349, 657],
        [-299, 721],
      ])
  } else if (count >= 3) {
    trail(
      [
        [-135, 289],
        [-71, 252],
        [-48, 214],
        [-7, 177],
        [57, 170],
      ],
      0.87,
      [205, 243],
    )
    trail(
      [
        [-98, 467],
        [-41, 408],
        [12, 399],
        [69, 444],
      ],
      0.92,
      [412, 470],
    )
    trail(
      [
        [-81, 549],
        [-32, 583],
        [-19, 613],
        [-52, 656],
        [-106, 693],
      ],
      0.81,
    )
  }
  for (const tower of map.sites.filter(isTall)) {
    const door = tower.x + 830 - width
    const walk: Point[] = count >= 5
      ? [[door - 4, 690], [door - 34, 722]]
      : [[door - 10, 662], [door - 52, 684], [door - 104, 668], [door - 130, 642]]
    lane([[door, 590], [door, 636], ...walk], 0.86)
  }
  if (moorRiver(map)) {
    c.save()
    c.translate(-rail, 0)
    lane([
      [-30, 650],
      [28, 618],
      [72, 612],
      [133, 604],
      [202, 562],
    ])
    lane(
      [
        [65, 105],
        [106, 149],
        [131, 215],
        [180, 251],
      ],
      0.78,
    )
    c.restore()
  } else if (count === 2 && rail) {
    trail(
      [
        [-20, 236],
        [17, 190],
        [57, 170],
      ],
      0.78,
      [187, 243],
    )
    trail(
      [
        [-20, 440],
        [12, 399],
        [69, 444],
      ],
      0.85,
      [450, 470],
    )
  }
}

export function stream(c: Brush, points: Point[], width: number, map: MapPlan, ink: boolean, pool?: Point) {
  const random = randomSource(width * 131)
  const bed = course(points, width * 0.5, false, random)
  if (pool) {
    for (const section of bed) {
      const distance = Math.hypot(section.x - pool[0], section.y - pool[1])
      section.width *= 1 + 1.5 * Math.exp(-((distance / width) ** 2))
    }
  }
  const winter = map.season === 'winter'
  wash(c, bed, 1.52, winter ? '#7095a747' : '#4164313b')
  wash(c, bed, 1.32, winter ? '#becdd2' : '#87754580')
  wash(c, bed, 1.22, winter ? '#fafafa' : '#cfba80')
  wash(c, bed, 1.12, winter ? '#83aabb' : ink ? '#5c5940' : '#657456')
  wash(c, bed, 1, winter ? '#def9ff' : ink ? '#a2cdd2' : '#87d6c6')
  wash(c, bed, 0.89, winter ? '#a0c8da' : ink ? '#649fb9' : '#46aea9')
  wash(c, bed, 0.71, winter ? '#83b5d0' : ink ? '#498daa' : '#318b99')
  wash(c, bed, 0.45, winter ? '#79aacc66' : '#0f63762b')
  for (const s of bed) {
    if (random() < 0.21) {
      const offset = s.width * (random() * 1.46 - 0.73)
      const x = s.x + s.dx * offset,
        y = s.y + s.dy * offset
      const length = random() * 6 + 2
      line(c, '#e0fff786', random() + 0.7, x - length, y, x + length * 0.7, y - 0.4)
      line(c, '#c6faf694', 1, x + 2, y + 2, x + length, y + 1.8)
    }
    const side = random() > 0.5 ? -1 : 1
    const offset = s.width * side * (1.15 + random() * 0.22)
    const x = s.x + s.dx * offset,
      y = s.y + s.dy * offset
    if (random() < 0.24) {
      const r = 1 + random() * 3
      oval(c, x, y + 1, r, r * 0.66, '#48351e84', -0.3)
      oval(c, x, y, r, r * 0.61, winter ? '#effbff' : '#b3ac88', -0.3)
      oval(c, x - 1, y - 0.6, r * 0.64, r * 0.42, '#fffbd882', -0.34)
    } else if (random() < 0.45 && !winter) {
      for (let i = 0; i < 4; i++) {
        const h = random() * 6 + 1
        line(c, i % 2 ? '#658136' : '#9aac48', 1.45, x, y, x + cos(i * 1.7) * 4, y - h)
      }
    }
  }
}
