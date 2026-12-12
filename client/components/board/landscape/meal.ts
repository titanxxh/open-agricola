import { fence, glow, line, oval, path, sin, type Brush } from './drawing'
import type { Landscape } from './sites'

const cloth = { meadow: '#9b493b', valley: '#286863', ink: '#bd4128' }

const frames = { meadow: [0, 315], valley: [316, 636], ink: [624, 960] } as const

export function handover(c: Brush, style: Landscape, winter: boolean, meal?: HTMLImageElement) {
  glow(c, 0, 2, 44, 39, winter ? '#d7edff' : '#ffefb6')
  fence(c, -24, -11, 2, 13, -1)
  if (winter) line(c, '#f5faff', 2, -24, -20, 1, -22)
  if (meal) {
    const [left, right] = frames[style]
    c.save()
    c.clip(new Path2D('M-22 -28H28V0L22 28H-28V0Z'))
    c.drawImage(meal, left, 0, right - left, meal.naturalHeight, -27, -27, 54, 54)
    c.restore()
  } else {
    path(c, 'M-24 12 Q-15 1 -3 5 Q8 9 18 4 Q16 17 -16 17Z', '#f2b17b', '#753d21', 1.5)
    path(c, 'M-26 11 L-19 8 L-14 19 L-21 24Z', '#65859a', '#52361f')
    path(c, 'M23 -19 Q3 -17 -3 -6 Q-6 0 4 -5 L22 -9Z', '#efab74', '#753d21')
    for (const x of [-7, 7]) {
      oval(c, x, 1, 8, 7, '#8c461e')
      oval(c, x, 0, 7, 6, '#e99732')
      line(c, '#ffe9aa', 2.5, x - 3, 0, x + 2, -4)
    }
  }
}

export function towel(c: Brush, t: number, style: Landscape) {
  c.translate(-21, -20)
  const hem = -1 + 3.5 * sin(2.4 * t) + 1.3 * sin(4.3 * t)
  const fold = 1.8 * sin(2.4 * t + 1)
  path(c, `M0 1 Q0 -2 3 -2 L11 -2 Q8 2 ${9 + fold} 6 L${10 + hem} 13
    Q${4 + hem} 16 ${hem} 13 Q${fold} 7 0 1Z`, '#fff0cf', '#775130', 1)
  path(c, `M3 0 Q${5 + fold} 8 ${3 + hem} 14 L${6 + hem} 14Z`, '#b8a387aa')
  line(c, cloth[style], 1.8, hem + 1, 11, hem + 8, 11.5)
}
