import { towel } from './meal'
import { glow, type Brush } from './drawing'
import { at, book, embers, fire, grass, juggle, mill, pennant, scatter, smoke, steam, swing, wheat } from './effects'
import { balance, cradleMobile, gate, writing } from './place-life'
import { locationFor } from './gathering'
import { gatheringLife } from './gathering-life'
import { inkActivity } from './ink-life'
import { grazing, paddocks, paintStock, type Arrivals } from './stock'
import { drift } from './seasonal'
import { fishing } from './fishing'
import { moorRiver } from './rivers'
import { butterfly, livestock, ripples, stork } from './animals'
import { extensionEdge, isTall, sceneCenter, type Landscape, type MapPlan, type Rect, type Site } from './sites'

function animate(
  c: Brush,
  p: Site,
  t: number,
  style: Landscape,
  map: MapPlan,
  homesteads?: HTMLImageElement,
  arrivals?: Arrivals,
) {
  const [x, y] = sceneCenter(p, style)
  const from = arrivals?.from.get(p.id)
  const arrival = from && arrivals ? { from, age: t - arrivals.start } : undefined
  t += p.seed * 19
  c.save()
  c.translate(x, y)
  const location = locationFor(p.id)
  if (location) gatheringLife(c, location, p, style, map.season, t)
  paintStock(c, p, style, t, arrival)
  const animal = paddocks[p.id]
  if (animal) grazing(c, animal, p.stock, t, style, map.season === 'winter', homesteads, arrival)
  else if (p.id === 'fishing') fishing(c, p.stock.food ?? 0, t, map, style, arrival)
  else if (isTall(p)) {
    smoke(c, 41, p.top + 12 - y, t)
    at(c, -35, p.top + 482 - y, () => embers(c, t * 0.9, 5, 13, '#ffbc3a'))
  } else if (!location && (style !== 'ink' || !inkActivity(c, p.id, t, map.season === 'winter')))
    activity(c, p, t, style, map.season === 'winter')
  c.restore()
}

function activity(c: Brush, p: Site, t: number, style: Landscape, winter: boolean) {
  const valley = style === 'valley'
  const meadow = style === 'meadow'
  switch (p.id) {
    case 'farm-expansion':
      at(c, -8, 18, () => swing(c, t * 0.71))
      break
    case 'house-building-56':
      at(c, 0, 12, () => swing(c, t))
      break
    case 'meeting-place':
      at(c, -8, -16, () => pennant(c, t, '#eb4c35'))
      break
    case 'grain-seeds':
      at(c, 0, 10, () => wheat(c, t, false))
      break
    case 'cultivation':
      if (valley) at(c, -31, 3, () => scatter(c, t * 0.69, 'grain'))
      else at(c, 0, 10, () => wheat(c, t, false))
      break
    case 'farmland':
      at(c, -9, 10, () => scatter(c, t * 0.62, 'earth'))
      break
    case 'farm-supplies-6':
      at(c, 17, 18, () => wheat(c, t, false))
      break
    case 'day-laborer':
      towel(c, t, style)
      break
    case 'side-job-6':
      at(c, meadow ? 16 : 20, meadow ? 8 : 1, () => {
        glow(c, 0, 0, 11, 10, '#ffab2385')
        c.scale(0.53, 0.53)
        fire(c, t * 0.75)
        steam(c, t * 0.9)
      })
      break
    case 'lessons':
      at(c, -9, valley ? -5 : 1, () => book(c, t))
      break
    case 'lessons-3':
    case 'lessons-56-2f':
      at(c, -6, meadow ? 1 : -15, () => writing(c, t, true))
      break
    case 'lessons-4':
    case 'lessons-56-variable':
      at(c, 3, meadow ? 1 : -23, () => writing(c, t, false))
      break
    case 'reed-bank':
      at(c, 0, 13, () => wheat(c, t, true))
      if (!winter) at(c, -24, 10, () => ripples(c, t, 13))
      break
    case 'traveling-players':
    case 'traveling-players-56':
      at(c, -1, 1, () => juggle(c, t))
      break
    case 'resource-market':
      at(c, 0, 11, () => steam(c, t * 0.86))
      break
    case 'resource-market-4':
      at(c, -10, 1, () => {
        c.rotate(-0.3)
        c.scale(0.78, 1.05)
        wheat(c, t, true)
      })
      break
    case 'resource-market-56':
      at(c, 1, -22, () => {
        c.scale(0.69, 0.69)
        pennant(c, t * 0.84, '#138289')
      })
      break
    case 'moor-resource-market-12':
      at(c, -10, meadow ? 0 : -13, () => steam(c, t))
      break
    case 'resource-trade-6':
      at(c, -1, -26, () => balance(c, t))
      break
    case 'animal-market-56': {
      const y = meadow ? 14 : 8
      at(c, -23, y, () => livestock(c, 'sheep', t, 7, 0.77))
      at(c, 20, y, () => livestock(c, 'cattle', t + 2, 7, 0.84))
      at(c, 0, y + 7, () => livestock(c, 'boar', t + 1, 9, 0.68))
      break
    }
    case 'corral-6':
      at(c, -7, 17, () => gate(c, t))
      break
    case 'fencing':
      at(c, 19, 17, () => swing(c, t))
      break
    case 'improvement-6':
      at(c, -13, meadow ? 1 : -11, () => swing(c, t * 0.72))
      break
    case 'grain-utilization':
    case 'major-improvement': {
      const bakery = p.id === 'grain-utilization'
      if (valley) {
        smoke(c, -19, -49, t)
        at(c, bakery ? -21 : -6, 11, () => {
          c.scale(0.68, 0.64)
          fire(c, t)
        })
      } else {
        smoke(c, bakery ? 33 : 10, bakery ? -17 : -24, t)
        at(c, bakery ? 37 : 0, 10, () => embers(c, t * 0.92, 9, 29, '#ffbf46'))
        if (bakery) at(c, -28, 11, () => wheat(c, t, false))
      }
      if (!bakery) at(c, 18, 22, () => swing(c, t))
      break
    }
    case 'vegetable-seeds':
      if (winter) at(c, -21, 11, () => grass(c, t, winter))
      else at(c, -2, -9, () => butterfly(c, t * 0.8, 23, '#ff862c'))
      break
    case 'modest-wish-children-56':
      at(c, 4, meadow ? -11 : -21, () => cradleMobile(c, t))
      break
    case 'wish-children':
      at(c, valley ? 28 : -22, 27, () => grass(c, t, winter))
      if (style !== 'ink') smoke(c, valley ? 15 : -4, valley ? -48 : -28, t)
      break
    case 'urgent-wish-children':
      if (valley) stork(c, t)
      else at(c, -30, 24, () => grass(c, t, winter))
      break
    case 'house-redevelopment':
      at(c, meadow ? -28 : 28, 1, () => swing(c, t * 0.76))
      break
    case 'farm-redevelopment':
      smoke(c, meadow ? -4 : 23, meadow ? -29 : -53, t)
      at(c, -52, 20, () => {
        c.scale(1.4, 1.4)
        gate(c, t * 0.79)
      })
      break
    case 'moor-infirmary':
      smoke(c, valley ? 40 : 22, -42, t)
      break
    case '':
      at(c, 30, 29, () => grass(c, t * 0.68, winter))
  }
}

function illustrationBounds(p: Site, style: Landscape) {
  if (p.round) return p
  const [x, y] = sceneCenter(p, style)
  const fishing = p.id === 'fishing'
  const left = Math.min(p.left, x - (fishing ? 58 : 31))
  const top = Math.min(p.top, y - (fishing ? 54 : 32))
  const right = Math.max(p.left + p.width, x + (fishing ? 65 : 31))
  const bottom = Math.max(p.top + p.height, y + 30)
  return { left, top, width: right - left, height: bottom - top, round: p.round }
}

export function paintDisabled(
  c: Brush,
  map: MapPlan,
  style: Landscape,
  homesteads?: HTMLImageElement,
) {
  const disabled = map.sites.filter((p) => p.disabled)
  if (!disabled.length) return []
  const bounds = disabled.map(p => illustrationBounds(p, style))
  for (const plot of disabled) animate(c, plot, 0, style, map, homesteads)
  c.save()
  c.globalCompositeOperation = 'saturation'
  c.fillStyle = '#808080'
  for (let i = 12; i >= 0; i--) {
    const margin = 4 + i * 2.25
    c.globalAlpha = 1 / (i + 1)
    c.beginPath()
    for (const p of bounds) {
      const radius = Math.min(p.width, p.height) * 0.32
      const edge = p.round ? margin + 6 : margin
      c.roundRect(p.left - edge, p.top - edge, p.width + 2 * edge, p.height + 2 * edge, edge + radius)
    }
    c.fill()
  }
  c.restore()
  return bounds
}

export function paintLife(
  c: Brush,
  map: MapPlan,
  style: Landscape,
  seconds: number,
  still: Rect[],
  homesteads?: HTMLImageElement,
  arrivals?: Arrivals,
) {
  c.clearRect(0, 0, map.width, map.height)
  const winter = map.season === 'winter'
  if (map.season) drift(c, map.season, map.width, map.height, seconds)
  for (const plot of map.sites) {
    if (!plot.disabled) animate(c, plot, seconds, style, map, homesteads, arrivals)
  }
  c.save()
  c.translate(map.width - 830, 0)
  if (style !== 'meadow') {
    const penMill = style === 'ink' && !winter
    at(c, penMill ? 702 : 705, penMill ? 355 : 359, () => {
      c.scale(0.62, 0.62)
      c.globalAlpha = 0.78
      mill(c, seconds * 0.65)
    })
    if (!winter) {
      at(c, 766, 410, () => ripples(c, seconds, 20))
      at(c, 724, 586, () => ripples(c, seconds + 1.3, 21))
      at(c, 775, 743, () => ripples(c, seconds + 2.4, 12))
      at(c, 372, 685, () => ripples(c, seconds + 2.7, 14))
    }
  } else {
    smoke(c, 749, 379, seconds)
    at(c, 729, 549, () => wheat(c, seconds, false))
  }
  c.restore()
  c.save()
  c.translate(extensionEdge(map), 0)
  if (!winter && map.count >= 5) {
    at(c, -221, 64, () => ripples(c, seconds, 10))
    at(c, -242, 226, () => ripples(c, seconds + 1.1, 13))
  }
  if (!winter && map.count === 6) at(c, -453, 721, () => ripples(c, seconds, 13))
  c.restore()
  if (!winter && moorRiver(map)) at(c, 71, 543, () => ripples(c, seconds, 17))
  for (const p of still) c.clearRect(p.left - 1, p.top - 1, p.width + 2, p.height + 2)
}
