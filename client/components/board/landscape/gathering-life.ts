import type { SeasonId } from '../../../../shared/seasons/types'
import { ripples } from './animals'
import { cos, glow, line, oval, path, sin, type Brush } from './drawing'
import { at, embers, grass, leafFall, swing } from './effects'
import { landmarkLayout, type Location } from './gathering'
import type { Landscape, Site } from './sites'

function winch(c: Brush, t: number) {
  const length = 46 + 9 * sin(t * 1.63)
  at(c, 0, 0, () => {
    c.rotate(1.6 * cos(t * 1.63))
    oval(c, 0, 0, 5.4, 5.4, '#4e2e18')
    oval(c, 0, 0, 4.2, 4.2, '#b56e27')
    line(c, '#f1c974', 1.7, -3.7, 0, 3.7, 0)
    line(c, '#e5b155', 1.4, 0, -3.9, 0, 3.9)
    oval(c, 0, 0, 1.6, 1.6, '#442417')
  })
  line(c, '#563115', 2.5, 3, 0, 3, length)
  line(c, '#ecba62', 1, 3.6, 1, 3.6, length)
  at(c, 3, length, () => {
    c.rotate(0.075 * sin(t * 2))
    path(c, 'M0 0Q0 3 3 4C10 9 -4 16 -5 6', null, '#382518', 4)
    path(c, 'M0 0Q0 3 3 4C10 9 -4 16 -5 6', null, '#e8bc75', 1.6)
    oval(c, 0, 0, 3.6, 3.6, '#74512a')
  })
}

function bulrushes(c: Brush, t: number, winter: boolean) {
  for (let i = 0; i < 4; i++) {
    const x = i * 3
    const dx = x + (i - 2) * 2 + 3.4 * sin(t * 1.9 + i * 0.32)
    const y = -13 + 5 * sin(i * 5)
    line(c, winter ? '#9d794f' : '#546525', 1.8, x, 0, dx, y)
    oval(c, dx, y, 2, 5, '#79361d', (dx - x) * 0.06)
    oval(c, dx - 0.6, y - 1.7, 1.3, 2.8, winter ? '#fffaf1' : '#da8035')
  }
}

function sawing(c: Brush, t: number) {
  for (const foot of [-11, 11]) {
    for (const side of [-1, 1]) {
      line(c, '#503118', 4.2, foot + side * 3, 5, foot - side * 5, 21)
      line(c, '#bc843e', 2.2, foot + side * 3, 5, foot - side * 5, 21)
    }
  }
  line(c, '#532e17', 6.3, -16, 6, 16, 6)
  line(c, '#e1a04d', 3.9, -16, 5, 16, 5)
  line(c, '#744327', 1.4, -4, 4, -4, 7)
  const stroke = 9 * sin(t * 4)
  at(c, stroke, stroke * 0.22, () => {
    c.rotate(0.2)
    path(c, 'M-18 -5H9V2L6 4L4 2L2 4L0 2L-2 4L-4 2L-6 4L-8 2L-10 4L-12 2L-15 3Z', '#c3cbd0', '#422b18', 1.3)
    path(c, 'M7 -8H17L19 0L12 5L7 2Z', '#c97b34', '#4a250d', 1.5)
    line(c, '#593519', 3.3, 12, -4, 14, 0)
    line(c, '#fff4d6', 1.3, -15, -3, 6, -3)
  })
  at(c, -4, 5, () => embers(c, 1.75 * t, 5, 12, '#ffe16d'))
}

export function gatheringLife(
  c: Brush,
  location: Location,
  p: Site,
  style: Landscape,
  season: SeasonId | undefined,
  t: number,
) {
  const winter = season === 'winter'
  const { width, base } = landmarkLayout(location, p, style)
  at(c, 0, base - width, () => {
    c.scale(width / 100, width / 100)
    switch (location) {
      case 'forest':
        at(c, -26, 75, () => grass(c, t, winter))
        if (season === 'autumn') at(c, 8, 41, () => leafFall(c, t))
        break
      case 'grove':
        at(c, -7, style === 'meadow' ? 49 : 55, () => sawing(c, t))
        if (season === 'autumn') at(c, 18, 38, () => leafFall(c, t))
        break
      case 'copse':
        at(c, -24, 79, () => grass(c, t + 1.7, winter))
        at(c, 23, 74, () => grass(c, t, winter))
        break
      case 'riverbank-forest':
        at(c, 15, 78, () => ripples(c, t, 21))
        at(c, 2, 90, () => ripples(c, t + 0.74, 17))
        break
      case 'clay-pit':
        at(c, 11, 53, () => swing(c, 0.87 * t, true))
        break
      case 'hollow':
        at(c, -5, 54, () => ripples(c, t * 0.69, 15))
        at(c, -34, 69, () => bulrushes(c, t, winter))
        break
      case 'western-quarry': {
        const radius = 16 + 3 * sin(t * 4.6) + 1.4 * cos(t * 9)
        glow(c, 6, 48, radius, radius, '#ffaf29f0')
        at(c, -25, 61, () => embers(c, t * 0.92, 8, 19, '#fff6d3'))
        break
      }
      case 'eastern-quarry':
        at(c, style === 'meadow' ? 8 : 16, 16, () => winch(c, t))
        break
    }
  })
}
