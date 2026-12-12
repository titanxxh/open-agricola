import { entryProgress, type Arrival } from './stock'
import { jumpFish, ripples } from './animals'
import { stampTile } from './atlas'
import { cos, glow, line, oval, path, sin, tau, type Brush } from './drawing'
import { at } from './effects'
import { sceneCenter, type Landscape, type MapPlan } from './sites'

const bank =
  'M-53 3C-50 -12 -37 -20 -26 -19Q-12 -27 7 -22C22 -21 32 -12 49 -8Q62 2 52 11Q48 20 29 22Q16 27 0 24C-20 24 -29 18 -39 19Q-57 14 -53 3Z'

export function fishingCove(c: Brush, style: Landscape) {
  const ink = style === 'ink'
  const edge = 'Q28 -24 14 -20Q-4 -26 -19 -20C-39 -19 -49 -8 -43 7C-39 22 -23 17 -13 22C1 27 16 24 31 19'
  const coast =
    style === 'meadow'
      ? 'M41 -15' + edge + 'Q47 15 47 6Q53 -8 41 -15Z'
      : 'M73 -11Q56 -5 41 -15' + edge + 'Q44 16 52 18Q64 21 77 17'
  glow(c, 4, 2, 72, 38, '#485d3894')
  path(c, coast, null, '#b8b671', 6)
  path(c, coast, ink ? '#529bad' : '#42aaaa', '#5d7b50', 2)
  glow(c, -4, -3, 48, 28, ink ? '#337c9d' : '#16838f')
  for (const [x, y] of [
    [-40, -3],
    [-38, -9],
    [-37, 11],
    [-31, 13],
    [-20, -19],
    [8, -22],
  ]) {
    oval(c, x, y, 3.4, 2.4, '#777350', -0.4)
    oval(c, x - 1, y - 1, 2.9, 1.7, '#d4ceae', -0.4)
  }
  line(c, '#a3e5c4', 1.1, -36, -5, -28, -6)
  line(c, '#b0ebd9', 1.35, -29, 10, -18, 9)
}

export function ice(c: Brush, frozen: boolean) {
  const surface = c.createLinearGradient(-3, -26, 4, 26)
  surface.addColorStop(0, '#789ab9')
  surface.addColorStop(0.34, '#a6d9ed')
  surface.addColorStop(0.72, '#71b6d8')
  surface.addColorStop(1, '#bfecfa')
  glow(c, 0, 0, 76, 44, '#4097c47c')
  path(c, bank, null, '#5c7c9b66', 13)
  path(c, bank, null, '#ffffff', 10)
  path(c, bank, null, '#bfddec', 4)
  c.fillStyle = surface
  c.fill(new Path2D(bank))
  c.save()
  c.clip(new Path2D(bank))
  path(c, 'M-49 13L-11 -26H1L-39 14ZM-37 23L-10 -5L-31 23ZM12 26L50 -13L42 -12L5 26Z', '#efffff58')
  path(
    c,
    'M-56 -2L-38 -1L-24 -8L-18 -5L-9 -13M-37 -1L-31 7L-34 13L-22 22M20 26L24 14L15 11L23 3M24 14L43 17L50 11M21 -24L15 -17L21 -14L18 -7',
    null,
    '#f6ffffdf',
    1.55,
  )
  path(c, 'M-25 -7L-18 -4L-12 -9M-37 0L-32 7L-35 13M26 15L42 18L47 14', null, '#5895b9bd', 0.8)
  c.restore()
  if (frozen) {
    oval(c, -2, -1, 14, 14, '#287ba591')
    at(c, -2, -1, () => {
      for (let i = 0; i < 6; i++) {
        c.rotate(tau / 6)
        line(c, '#fff', 2.2, 0, 0, 0, 11)
        line(c, '#fff', 1.55, 0, 8, 3, 5.5)
        line(c, '#fff', 1.55, 0, 8, -3, 5.5)
      }
    })
  } else {
    oval(c, -2, 0, 18.5, 9.8, '#fff')
    oval(c, -2, -1, 16.6, 8, '#5789a4')
    oval(c, -2, -2, 15, 6.9, '#103d55')
    oval(c, -2, 0.2, 14.4, 5.1, '#166078')
    line(c, '#d7f6ff', 1.4, -12, 2, -7, 3)
    line(c, '#7dc9db', 1.2, 1, 1, 7, 1)
  }
}

export function fishingBank(c: Brush, map: MapPlan, style: Landscape, seasons?: HTMLImageElement) {
  const p = map.sites.find((p) => p.id === 'fishing')
  if (!p || map.season !== 'winter') return
  const [x, y] = sceneCenter(p, style)
  at(c, x, y, () => {
    glow(c, 0, -6, 91, 58, '#f8ffff')
    if (style === 'meadow') c.scale(0.76, 0.72)
    ice(c, !!map.frozen)
    if (seasons) stampTile(c, seasons, 2, 36, -5, 59)
    for (let i = 0; i < 5; i++) {
      const dx = i * 2 - 51,
        dy = 3 - (i % 2)
      line(c, '#6a6748', 1.4, dx, dy, dx - 4 + i, dy - 12 - i)
      oval(c, dx - 4 + i, dy - 12 - i, 1.6, 4, '#926044', -0.24)
      oval(c, dx - 4 + i, dy - 15 - i, 2, 1.6, '#fbffff')
    }
    oval(c, -48, 4, 9, 2.3, '#fff')
  })
}

function shoal(c: Brush, food: number, t: number, winter: boolean, arrival?: Arrival) {
  for (let i = 0; i < Math.min(18, food); i++) {
    const phase = t * (0.56 + (i % 4) * 0.082) + 2.4 * i
    const side = cos(phase) > 0 ? 1 : -1
    const x = sin(phase) * (winter ? 23 : 16)
    const y = (winter ? (i % 2 ? 1 : -1) * (10 + (i % 6)) : (i % 4) * 4 - 5) + 2.6 * cos(phase * 1.7)
    c.save()
    const progress = entryProgress(arrival, 'food', i)
    c.globalAlpha *= 0.35 + 0.65 * progress
    c.translate(x - side * (1 - progress) * 15, y)
    const k = Math.max(0.68, (winter ? 1.08 : 1.23) - food * 0.023)
    c.scale(k * side, k)
    c.rotate(0.23 * sin(phase * 2))
    const tint = winter ? '#215f877d' : '#154c5ae0'
    oval(c, 0, 0, 5, 2.5, tint)
    const flick = 1.4 * sin(phase * 8)
    line(c, tint, 2.2, -4, 0, -7, -1.8 + flick)
    line(c, tint, 2.2, -4, 0, -7, 1.8 + flick)
    if (!winter) {
      oval(c, 0, 0, 4.1, 1.8, i % 2 ? '#ff9a48' : '#9fe1dc')
      line(c, '#ffe4a8', 1.1, -2, 1, 2, 1)
    }
    oval(c, 2, -0.6, 0.82, 0.82, winter ? '#dcfcffd9' : '#132d3e')
    c.restore()
  }
}

export function fishing(
  c: Brush,
  food: number,
  t: number,
  map: Pick<MapPlan, 'season' | 'frozen'>,
  style: Landscape,
  arrival?: Arrival,
) {
  if (map.season !== 'winter') {
    c.translate(style === 'meadow' ? -7 : -18, style === 'meadow' ? 4 : 8)
    glow(c, 0, 3, 34, 12, '#318b99c9')
    shoal(c, food, t, false, arrival)
    if (food > 0) jumpFish(c, t)
    else ripples(c, t, 20)
    return
  }
  if (style === 'meadow') c.scale(0.76, 0.72)
  shoal(c, food, t * 0.55, true, arrival)
  if (!map.frozen) {
    at(c, -2, -1, () => ripples(c, t, 12))
    const x = -1 + 1.5 * sin(t * 1.5),
      y = 1.7 * sin(3 * t)
    line(c, '#6a4134', 2.7, -35, 7, -17, -18)
    line(c, '#c98841', 1.5, -35, 6, -17, -19)
    line(c, '#365a739f', 0.95, -17, -19, x, -9 + y)
    line(c, '#365a73', 1.3, x, -9 + y, x, y)
    oval(c, x, y - 3, 3.2, 5, '#661e16')
    oval(c, x, y - 3, 2.5, 4.2, '#ff5529')
    oval(c, x, y, 2.8, 2.2, '#fff1ca')
  }
  for (let i = 0; i < 6; i++) {
    const x = sin(i * 41 + 1) * 42,
      y = cos(i * 3 - 1) * 14
    const radius = Math.max(0, sin(t * 3 + i * 4)) ** 3 * 6
    if (radius < 0.35) continue
    line(c, '#fff', 1.6, x - radius, y, x + radius, y)
    line(c, '#fff', 1.6, x, y - radius, x, y + radius)
  }
}
