import { publicAssetUrl } from '../../../utils/public-asset-url'
import { stampTile } from './atlas'
import { bitmap } from './canvas'
import { fence, glow, randomSource, type Brush } from './drawing'
import { at, leafFall, smoke, wheat } from './effects'
import { ice, fishing } from './fishing'
import { locationFrame } from './gathering'
import { stream } from './paths'
import { drift } from './seasonal'
import type { Landscape } from './sites'
import { bridge, cropField, pasture } from './terrain'

export type CalendarLayout = { frozen: boolean; compact: boolean }
export const calendarSize = { width: 743, height: 529 }

function atPond(c: Brush, y: number, paint: () => void) {
  at(c, 257, y, () => {
    c.scale(0.8, 0.8)
    paint()
  })
}

function countryside(c: Brush, style: Landscape, pond: number, ground?: HTMLImageElement) {
  const random = randomSource(4173)
  const ink = style === 'ink'
  pasture(c, calendarSize.width, calendarSize.height, random, ink, ground)
  const snow = c.createRadialGradient(152, 36, 96, 152, 36, 275)
  snow.addColorStop(0, '#b7d5e9')
  snow.addColorStop(0.44, '#e6f6fffa')
  snow.addColorStop(1, '#ffffff00')
  c.fillStyle = snow
  c.fillRect(0, 0, calendarSize.width, calendarSize.height)
  glow(c, 552, 50, 294, 244, '#e6f6a8b0')
  glow(c, 128, 478, 338, 236, '#d18338')
  glow(c, 547, 492, 260, 236, '#ffdc70ef')
  for (let i = 0; i < 90; i++) {
    const x = random() * 350
    const y = random() * 238
    glow(c, x, y, 15 + random() * 66, 9 + random() * 28, i % 2 ? '#f5fcff88' : '#8ab5ce44')
    glow(c, x, calendarSize.height - y, 22 + random() * 87, 10 + random() * 37, i % 2 ? '#ce6e2a55' : '#ffd77a88')
  }
  stream(c, [[-24, 263], [62, 274], [136, 265], [197, 254], [223, 225], [218, 204], [253, pond]], 22, false, ink)
  bridge(c, 114, 269, 43, 1.38)
  glow(c, 239, pond, 134, 87, '#f5fbff')
  glow(c, 371, 251, 175, 167, '#fff7c9')
  glow(c, 371, 251, 130, 120, '#fff3d1')
  cropField(c, 503, 228, 66, 40, random, true)
  fence(c, 468, 259, 6, 13, -1.3)
}

export async function calendar(style: Landscape, { frozen, compact }: CalendarLayout) {
  const image = (file: string) => bitmap(publicAssetUrl('/assets/' + file)).catch(() => undefined)
  const [seasons, woods, sites, market, ground] = await Promise.all([
    image('landscapes/seasons.webp'),
    image(`landscapes/${style}-woods.webp`),
    image(`landscapes/${style}-sites.webp`),
    image(style === 'ink' ? 'landscapes/ink-village.webp' : `landscapes/${style}-places.webp`),
    style === 'meadow' ? image('revised/background.jpg') : undefined,
  ])
  const pond = compact ? 186 : 160
  const barn = compact ? 63 : 84
  const harvest = compact ? -22 : 0

  function paint(c: Brush) {
    countryside(c, style, pond, ground)
    if (seasons) {
      if (sites) stampTile(c, sites, locationFrame('grove', 'winter').index, 224, pond - 30, barn * 0.76)
      stampTile(c, seasons, 0, 317, pond - 43, barn * 0.8)
      stampTile(c, seasons, 1, 269, pond - 31, barn)
    }
    atPond(c, pond, () => ice(c, frozen))
    fence(c, 404, pond - 13, 9, 14, -1.3)
    if (woods) stampTile(c, woods, locationFrame('grove', 'spring').index, 492, pond - 5, compact ? 78 : 105)
    if (seasons) {
      stampTile(c, seasons, 5, compact ? 451 : 442, pond + 16, compact ? 50 : 61)
      stampTile(c, seasons, 7, 526, pond + 22, 41)
    }
    at(c, 0, harvest, () => {
      cropField(c, 480, 378, 107, 61, randomSource(328))
      fence(c, 495, 338, 4, 12, -1.3)
      fence(c, 200, 425, 6, 13, 1.2)
      if (woods) stampTile(c, woods, locationFrame('grove', 'autumn').index, 245, 409, compact ? 88 : 103)
      if (seasons) {
        stampTile(c, seasons, 13, 302, 432, 76)
        stampTile(c, seasons, 10, 516, 441, 65)
      }
      if (market) stampTile(c, market, 2, 453, 444, 86)
    })
  }

  function animate(c: Brush, t: number) {
    c.clearRect(0, 0, calendarSize.width, calendarSize.height)
    if (seasons) smoke(c, 269 + barn * 0.28, pond - 31 - barn * 0.92, t)
    if (!frozen) atPond(c, pond, () => fishing(c, 2, t, { season: 'winter', frozen }, 'valley'))
    at(c, 200, 0, () => drift(c, 'winter', 144, pond + 32, t, 1.5))
    at(c, 453, pond - 90, () => drift(c, 'spring', 87, 114, t, 7))
    if (woods) at(c, 232, harvest + 385, () => leafFall(c, t * 0.67))
    at(c, 499, harvest + 390, () => wheat(c, t, false))
  }

  return { paint, animate }
}
