import type { SeasonId } from '../../../../shared/seasons/types'
import { glow, oval, sin, type Brush } from './drawing'
import { at, leafFall } from './effects'
import type { Landscape } from './sites'

export const panelSize = { width: 216, height: 120 }
const panels = { winter: 0, spring: 1, autumn: 2, summer: 3 }

export function seasonPicture(c: Brush, sheet: HTMLImageElement, season: SeasonId) {
  const w = sheet.naturalWidth / 2
  const h = sheet.naturalHeight / 2
  const frame = panels[season]
  c.drawImage(sheet, (frame % 2) * w, Math.floor(frame / 2) * h, w, h, 0, 0, panelSize.width, panelSize.height)
}

const details = {
  meadow: { candles: [[102, 63], [110, 63]], bloom: 67, maple: 32, oven: [166, 64] },
  valley: { candles: [[103, 65]], bloom: 83, maple: 48, oven: [168, 63] },
  ink: { candles: [[116, 68]], bloom: 83, maple: 32, oven: [166, 67] },
} as const

function oven(c: Brush, t: number) {
  const flicker = sin(5 * t) + 0.5 * sin(14 * t)
  glow(c, 0, 4, 27 + 3 * flicker, 24 + 4 * flicker, '#ff850bc9')
  for (let i = -1; i <= 1; i++) {
    const height = 4 + sin(t * 8 + i * 2) * 2 + (i === 0 ? 3 : 0)
    oval(c, i * 4, 3 - height / 2, 2.6, height, '#ffcc23d5', sin(t * 6 + i) * 0.27)
    oval(c, i * 4, 2, 1.4, height * 0.56, '#fff38b')
  }
}

export function animatePicture(c: Brush, scene: SeasonId, style: Landscape, t: number) {
  c.clearRect(0, 0, panelSize.width, panelSize.height)
  const detailsForStyle = details[style]
  c.save()
  if (scene === 'winter') {
    for (const [x, y] of detailsForStyle.candles) {
      const flame = sin(4 * t + x) + 0.4 * sin(9 * t)
      glow(c, x, y, 29 + 4 * flame, 24 + 5 * flame, '#ffb52cda')
      oval(c, x, y - flame, 1.7, 4 + flame, '#fffadc', 0.18 * flame)
    }
  } else if (scene === 'spring') {
    for (let i = 0; i < 4; i++) {
      const age = (t * 0.24 + i * 0.25) % 1
      c.globalAlpha = sin(age * Math.PI)
      const x = detailsForStyle.bloom + 17 * i + 12 * age + 8 * sin(age * 8 + i)
      oval(c, x, 22 + age * 75, 3.8, 2.6, '#ffe4e6', age * 8)
      oval(c, x, 23 + age * 75, 3, 1.6, '#e98084', age * 8)
    }
  } else if (scene === 'autumn') {
    at(c, detailsForStyle.maple, 56, () => {
      c.scale(1.26, 1.4)
      leafFall(c, t * 0.85)
    })
  } else {
    const [x, y] = detailsForStyle.oven
    at(c, x, y, () => oven(c, t))
  }
  c.restore()
}
