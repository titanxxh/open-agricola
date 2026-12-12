import { ripples } from './animals'
import type { Brush } from './drawing'
import { at, book, embers, fire, pennant, scatter, smoke, wheat } from './effects'

export function inkActivity(c: Brush, id: string, t: number, winter: boolean): boolean {
  switch (id) {
    case 'house-building-56':
      at(c, 0, 11, () => scatter(c, t, 'wood'))
      break
    case 'meeting-place':
      at(c, -16, -19, () => pennant(c, t, '#cf4022'))
      break
    case 'grain-seeds':
      at(c, -11, -1, () => scatter(c, t, 'grain'))
      break
    case 'cultivation':
      at(c, 20, 6, () => scatter(c, t, 'grain'))
      break
    case 'reed-bank':
      at(c, 17, 1, () => wheat(c, t, true))
      if (!winter) at(c, -23, 10, () => ripples(c, t, 13))
      break
    case 'lessons':
      at(c, 8, 2, () => book(c, t))
      break
    case 'farm-supplies-6':
      at(c, -21, 7, () => wheat(c, t, false))
      break
    case 'major-improvement':
      at(c, 24, 4, () => {
        c.scale(0.65, 0.65)
        fire(c, t)
      })
      at(c, 0, 16, () => embers(c, t * 0.96, 12, 19, '#ffbc3a'))
      break
    case 'grain-utilization':
      at(c, 3, 10, () => {
        c.scale(0.68, 0.62)
        fire(c, t)
      })
      smoke(c, 2, -48, t)
      break
    case 'fencing':
      at(c, 21, -13, () => scatter(c, t, 'wood'))
      break
    case 'moor-infirmary':
      smoke(c, 6, -8, t)
      break
    default:
      return false
  }
  return true
}
