import { publicAssetUrl } from '../../../utils/public-asset-url'
import { bitmap } from './canvas'
import { glow, type Brush } from './drawing'
import { at, leafFall } from './effects'
import { ice, fishing } from './fishing'
import { drift } from './seasonal'
import type { Landscape } from './sites'

export type CalendarLayout = { frozen: boolean; compact: boolean }
export const calendarSize = { width: 743, height: 529 }

const landmarks = {
  meadow: { pond: [243, 203], orchard: [371, 58], maple: [212, 372] },
  valley: { pond: [246, 198], orchard: [382, 53], maple: [238, 365] },
  ink: { pond: [245, 195], orchard: [388, 57], maple: [220, 362] },
} as const

export async function calendar(style: Landscape, { frozen, compact }: CalendarLayout) {
  const landscape = await bitmap(publicAssetUrl(`/assets/landscapes/${style}-almanac.webp`))
  const { pond, orchard, maple } = landmarks[style]
  const { width, height } = calendarSize
  function atPond(c: Brush, paint: () => void) {
    at(c, pond[0], pond[1], () => {
      const scale = compact ? 0.86 : 0.79
      c.scale(scale, scale)
      paint()
    })
  }

  function paint(c: Brush) {
    c.drawImage(landscape, 0, 0, width, height)
    c.fillStyle = '#fff6db1f'
    c.fillRect(0, 0, width, height)
    glow(c, 370, 255, 142, 139, '#fff0bc')
    glow(c, 370, 255, 103, 102, '#fff6d8')
    atPond(c, () => {
      glow(c, 0, 0, 85, 53, '#e5f5ff')
      ice(c, frozen)
    })
  }

  function animate(c: Brush, t: number) {
    c.clearRect(0, 0, width, height)
    if (!frozen) atPond(c, () => fishing(c, 2, t, { season: 'winter', frozen }, 'valley'))
    c.save()
    c.beginPath()
    c.rect(194, 0, 355, height)
    c.clip()
    at(c, 192, 0, () => drift(c, 'winter', 140, 194, t, 1.55))
    at(c, orchard[0], orchard[1], () => drift(c, 'spring', 151, 122, t, 5))
    at(c, maple[0], maple[1], () => leafFall(c, t * 0.67))
    at(c, 444, 314, () => drift(c, 'summer', 103, 142, t, 8))
    c.restore()
  }

  return { paint, animate }
}
