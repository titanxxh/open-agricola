import {
  cos,
  fence,
  glow,
  line,
  oval,
  path,
  randomSource,
  shadow,
  sin,
  type Brush,
  type Point,
} from './drawing'
import { fishingCove } from './fishing'
import { paths, stream } from './paths'
import { seasonGround } from './seasonal'
import type { Landscape, MapPlan } from './sites'

type Random = () => number

function track(c: Brush, d: string, layers: [number, string][]) {
  const spline = new Path2D(d)
  for (const [width, color] of layers) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke(spline)
  }
}

export function bridge(c: Brush, x: number, y: number, length: number, angle: number) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  glow(c, 2, 7, length * 0.75, 22, '#11301fe0')
  const n = Math.ceil(length / 6)
  const w = length / n,
    left = -length / 2
  for (let i = 0; i < n; i++) {
    const dy = -sin(((i + 0.5) * Math.PI) / n) * 6
    const u = left + w * i
    c.fillStyle = '#614225'
    c.fillRect(u, -10 + dy, w + 0.5, 22)
    c.fillStyle = i % 2 ? '#bd7f43' : '#c9985a'
    c.fillRect(u, -9 + dy, w - 0.8, 18)
    line(c, '#fce0a1', 1, u + 1, -9 + dy, u + 1, 7 + dy)
  }
  for (const v of [-9, 10]) {
    for (const i of [0, 1, 2, 3, 4]) {
      const u = left + (length * i) / 4
      line(c, '#4e3221', 4, u, v, u, v - 9 - sin(i * 0.785) * 5)
    }
    const rail = 'M' + left + ' ' + (v - 8) + ' Q0 ' + (v - 20) + ' ' + -left + ' ' + (v - 8)
    track(c, rail, [
      [4, '#60371f'],
      [2, '#c78241'],
      [0.9, '#ffda86'],
    ])
  }
  c.restore()
}

export function cropField(
  c: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  rng: Random,
  green = false,
  snow = false,
) {
  c.save()
  c.translate(x, y)
  c.transform(1, -0.09, -0.34, 1, 0, 0)
  glow(c, 0, 1, w * 0.76, h * 0.78, '#5c4a1bd6')
  const rows = Math.max(3, Math.floor(h / 6))
  for (let j = 0; j < rows; j++) {
    const v = -h / 2 + (h * (j + 0.8)) / rows
    const u = -w / 2 + rng() * 3
    if (snow) {
      const x0 = u + rng() * 6,
        x1 = w / 2 - rng() * 6
      line(c, '#83796b99', 6.6, x0, v, x1, v)
      line(c, '#cadae6', 5.9, x0, v - 1, x1, v - 1)
      line(c, '#f6fcff', 3.6, x0 + rng() * 7, v - 2, x1, v - 2)
      for (let i = x0 + rng() * 10; i < x1; i += 7 + rng() * 14) {
        line(c, '#99784aab', 1.5, i, v - 1, i + 0.5 + rng() * 2, v - 3 - rng() * 3)
        if (rng() > 0.58) oval(c, i - 2, v - 0.3, 4.2, 1.4, '#ffffffb2', -0.2)
      }
      continue
    }
    line(c, '#7d552b', 7, u, v, w / 2 - rng() * 3, v)
    for (let i = u; i < w / 2; i += 1.8) {
      const t = 3 + rng() * 5
      line(c, green ? '#638124' : '#ca7c28', 2.2, i, v + 1, i + 1, v - t)
      line(c, green ? '#b0cd49' : '#f3c042', 1.6, i, v, i + 2, v - t - 1)
      oval(c, i + 2, v - t - 1, 1.1, 1.8, green ? '#daed73' : '#ffe78b', 0.4)
    }
  }
  c.restore()
}

function flowers(c: Brush, u: number, v: number, r: number, rng: Random) {
  const color = ['#fff3cb', '#fff6d9', '#ffcd39', '#e95136', '#d4b4ed'][Math.floor(rng() * 5)]
  for (let i = 0; i < 13; i++) {
    const x = u + r * (rng() - 0.5) * 2,
      y = v + r * (rng() - 0.5)
    const h = rng() * 3 + 1.6
    line(c, '#41632c96', 1.6, x, y, x + 1, y - h)
    if (i % 3) {
      oval(c, x + 1, y + 1 - h, 1.7, 1.2, '#526321af')
      oval(c, x + 1, y - h, 1.4, 1, color)
    }
  }
}

function speckle(c: Brush, w: number, h: number, rng: Random) {
  const count = (w * h) / 50
  for (let i = 0; i < count; i++) {
    c.fillStyle = i % 3 ? '#ffef962b' : '#2d451c29'
    c.fillRect(rng() * w, rng() * h, rng() * 4.6 + 0.5, rng() * 1.8 + 0.5)
  }
  for (let i = 0; i < w * 0.9; i++) {
    const x = rng() * w,
      y = rng() * h
    const color = ['#2649204b', '#f6eb8c7f', '#70903390'][i % 3]
    for (let j = 0; j < 4; j++) {
      const u = x + rng() * 7,
        v = y + rng() * 4
      line(c, color, 1.2, u, v, u + (rng() - 0.35) * 4, v - 1 - rng() * 3)
    }
  }
}

function grass(c: Brush, w: number, h: number, rng: Random, ink: boolean) {
  const turf = c.createLinearGradient(0, 0, w * 0.6, h)
  turf.addColorStop(0, '#a5be53')
  turf.addColorStop(0.42, '#a1bf59')
  turf.addColorStop(0.75, '#bfca66')
  turf.addColorStop(1, '#88ad53')
  c.fillStyle = turf
  c.fillRect(0, 0, w, h)
  const washes = ink
    ? ['#dabc56af', '#fde992c9', '#65773975', '#80833170', '#ebd99594']
    : ['#f1d16083', '#faffaf6b', '#386c4075', '#4a772293', '#26725959', '#dcb64c80']
  for (let j = 0; j < w * 0.6; j++) {
    const r = rng() * 145 + 12
    glow(c, rng() * w, rng() * h, r, r * (0.3 + rng() * 0.75), washes[j % washes.length])
  }
  for (let i = 0; i < w * 3; i++) {
    const r = rng() * 17 + 4
    oval(c, rng() * w, rng() * h, r, r * 0.48, i % 2 ? '#fff5a20e' : '#2058270c', -0.22)
  }
}

function verge(c: Brush, x: number, y: number, width: number, rng: Random, snow: boolean) {
  glow(c, x, y, width, width * 0.56, snow ? '#99b9d144' : '#69883f55')
  for (let i = 0; i < 27; i++) {
    const dx = (rng() - 0.5) * width
    const dy = (rng() - 0.5) * width * 0.47 + Math.sin(dx / 13) * 7
    const u = x + dx, v = y + dy
    oval(c, u, v, 3 + rng() * 6, 2 + rng() * 2, snow ? '#fffdfd89' : '#c9d87551', -0.4)
    if (!snow && i % 4 === 0) flowers(c, u, v, 7, rng)
  }
}

export function pasture(c: Brush, width: number, height: number, rng: Random, ink: boolean, ground?: HTMLImageElement) {
  if (ground) {
    const texture = c.createPattern(ground, 'repeat')
    if (texture) {
      c.fillStyle = texture
      c.fillRect(0, 0, width, height)
    }
  } else grass(c, width, height, rng, ink)
  speckle(c, width, height, rng)
  for (let i = 0; i < width / 6; i++) flowers(c, rng() * width, rng() * height, 7 + rng() * 9, rng)
}

export function terrain(c: Brush, map: MapPlan, style: Landscape, ground?: HTMLImageElement) {
  const { width, height, count, rail } = map
  const east = width - 830
  const rng = randomSource(519)
  const ink = style === 'ink'
  const snow = map.season === 'winter'
  pasture(c, width, height, rng, ink, ground)
  seasonGround(c, map)
  c.save()
  c.translate(east, 0)
  paths(c, map, style === 'meadow')
  if (style !== 'meadow') {
    if (!snow) {
      c.save()
      c.translate(206, 539)
      fishingCove(c, style)
      c.restore()
    }
    stream(
      c,
      [
        [224, 329],
        [232, 370],
        [224, 407],
        [222, 448],
        [221, 485],
        [269, 535],
        [282, 566],
        [258, 611],
        [302, 646],
        [368, 689],
        [379, 733],
        [345, 813],
      ],
      33,
      snow,
      ink,
      [224, 452],
    )
    scatterStones(c, [183, 440], 7)
    scatterStones(c, [255, 478], 6)
    bridge(c, 258, 610, 70, -0.03)
    stream(
      c,
      [
        [862, 246],
        [798, 272],
        [754, 315],
        [744, 366],
        [766, 420],
        [761, 447],
        [725, 546],
        [716, 626],
        [738, 696],
        [776, 757],
        [751, 823],
      ],
      46,
      snow,
      ink,
    )
    bridge(c, 761, 447, 84, -0.18)
    if (!ink) bridge(c, 716, 626, 94, 0.22)
    verge(c, 692, 332, 42, rng, snow)
    verge(c, 431, 714, 63, rng, snow)
    verge(c, 792, 566, 40, rng, snow)
    fence(c, 665, 380, 5, 14, -2)
    fence(c, 365, 761, 6, 15, -1.5)
  }
  if (count >= 5) {
    stream(
      c,
      [
        [-207, -20],
        [-177, 35],
        [-222, 96],
        [-277, 162],
        [-276, 206],
        [-261, 239],
        [-305, 285],
        [-343, 322],
        [-351, 365],
        [-351, 411],
        [-367, 468],
        [-357, 540],
        [-382, 602],
        [-409, 641],
        [-428, 703],
        [-480, 750],
        [-482, 822],
      ],
      29,
      snow,
      ink,
    )
    if (!ink) bridge(c, -305, 285, 63, 0.26)
    bridge(c, -351, 411, 60, -0.22)
    verge(c, -277, 595, 78, rng, snow)
    fence(c, -339, 581, 6, 15, -1.3)
  } else if (count >= 3) {
    verge(c, -83, 727, 100, rng, snow)
    fence(c, -141, 683, 7, 15, -1.4)
  }
  if (count === 6) {
    bridge(c, -409, 641, 75, 0.42)
    verge(c, -480, 681, 62, rng, snow)
    verge(c, -414, 764, 68, rng, snow)
  }
  c.restore()
  if (rail) {
    if (count !== 5) {
      stream(
        c,
        [
          [-42, 303],
          [37, 325],
          [85, 390],
          [42, 486],
          [70, 549],
          [72, 612],
          [61, 670],
          [100, 736],
          [105, 834],
        ],
        51,
        snow,
        ink,
      )
      bridge(c, 72, 612, 93, -0.12)
    } else bridge(c, east - 409, 641, 64, 0.42)
  }
}

export function orchard(c: Brush, x: number, y: number, radius: number, rng: Random) {
  shadow(c, x, y, radius * 1.3)
  line(c, '#4a3622', radius * 0.36, x, y, x, y - radius * 1.6)
  const palette = ['#234821', '#386421', '#53802c', '#739c30', '#93b73b', '#b6c846']
  for (let j = 0; j < 5; j++) {
    const cx = x + cos(j * 4) * radius * 0.5,
      cy = y - radius * (1.34 + j / 7)
    for (let k = 0; k < 25; k++) {
      const a = rng() * Math.PI * 2,
        r = Math.sqrt(rng()) * radius * 0.57
      const px = cx + cos(a) * r,
        py = cy + sin(a) * r
      const n = (1 - (py - cy + (px - cx) * 0.48) / radius) * 2.3
      oval(
        c,
        px,
        py,
        radius * 0.26,
        radius * 0.23,
        palette[Math.min(5, Math.max(0, Math.floor(n + rng() * 1.6 - 0.5)))],
      )
    }
  }
}

export function market(c: Brush, x: number, y: number, width: number, color: string) {
  c.save()
  c.translate(x, y)
  c.scale(width / 56, width / 56)
  shadow(c, 0, 19, 31)
  path(c, 'M-21 -7V16H21V-7Z', '#704221', '#563118')
  path(c, 'M-23 10H23V20H-23Z', '#ba763a', '#63401f')
  for (let i = 0; i < 8; i++) oval(c, -18 + i * 5, 8, 3.2, 3.7, ['#eeb140', '#ee7448', '#a4bd55'][i % 3])
  for (let i = 0; i < 7; i++) {
    const left = i * 8 - 28
    const fill = i % 2 ? '#fff0c0' : color
    path(c, 'M' + left + ' -6 l5 -15 h8 l-5 15 v5 q-4 5 -8 0 Z', fill, '#58321cb0', 0.8)
  }
  line(c, '#77381a', 1.8, -23, -21, 33, -21)
  c.restore()
}

export function scatterStones(c: Brush, at: Point, r: number) {
  const [x, y] = at
  for (let i = 0; i < 5; i++) {
    const x1 = x + cos(i * 2.28) * r * 0.7,
      y1 = y - sin(i * 2.28) * r * 0.3
    oval(c, x1, y1 + 1, r * 0.47, r * 0.28, '#5c5a43')
    oval(c, x1, y1 - 1, r * 0.43, r * 0.26, '#b0ae93')
    oval(c, x1 - 2, y1 - 2, r * 0.2, r * 0.15, '#ddd2b2')
  }
}
