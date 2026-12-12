import { cos, line, oval, path, sin, type Brush } from './drawing'
import { at } from './effects'

const oak = '#543119'
const brass = '#efae36'

export function balance(c: Brush, t: number) {
  const tilt = 0.23 * sin(t * 2.06) + 0.035 * sin(t * 4.12)
  const x = 15 * cos(tilt)
  const y = 15 * sin(tilt)
  line(c, oak, 5, 0, -4, 0, 26)
  line(c, brass, 2.5, 0, -4, 0, 26)
  path(c, 'M-8 26L0 20L8 26V28H-8Z', brass, oak, 1.3)
  line(c, oak, 4, -x, -y, x, y)
  line(c, '#ffcf58', 1.8, -x, -y - 0.3, x, y - 0.3)
  oval(c, 0, 0, 3.6, 3.6, oak)
  oval(c, 0, -0.3, 2.2, 2.2, '#ffdc55')
  for (const side of [-1, 1]) {
    at(c, x * side, y * side, () => {
      const lag = side * 0.76 * cos(t * 2.06)
      for (const hook of [-6, 6]) {
        line(c, oak, 1.5, 0, 0, hook + lag, 13)
        line(c, '#ffe397', 0.6, 0, 0, hook + lag, 13)
      }
      oval(c, 0, 0, 2.3, 2.3, oak)
      oval(c, 0, 0, 1.4, 1.4, '#ffdb60')
      c.translate(lag, 13)
      if (side < 0) {
        path(c, 'M-4 0L-3 -4L0 -6L3 -5L5 0Z', '#777980', oak)
        line(c, '#e7e5d9', 1.4, -2.8, -3, 0, -5)
      } else {
        path(c, 'M-4 0V-5H4V0Z', '#c4522c', oak)
        line(c, '#ffa962', 1.3, -3, -3.7, 3, -3.7)
      }
      path(c, 'M-7 -1H7Q6 4 0 4Q-6 4 -7 -1Z', brass, oak, 1.4)
      line(c, '#fff3ae', 1.1, -5, 0, 5, 0)
    })
  }
}

export function writing(c: Brush, t: number, chalk: boolean) {
  const progress = (t * 0.29) % 1
  const stroke = Math.min(1, progress / 0.75)
  const returning = Math.max(0, (progress - 0.75) / 0.25)
  const x = 10 * (stroke - returning)
  const y = 1.4 * sin(stroke * 29) * (1 - returning) - 4 * sin(Math.PI * returning)
  if (!chalk) {
    c.save()
    c.globalAlpha = Math.min(1, (1 - progress) * 5)
    line(c, '#805230', 1.1, 0, 0, 10 * stroke, 0)
    c.restore()
  }
  at(c, x, y, () => {
    c.rotate(sin(t * 8) * 0.13)
    if (chalk) {
      line(c, '#523728', 4.5, 0, 0, 9, 5)
      line(c, '#fffbe2', 3, 0, 0, 9, 5)
      return
    }
    path(c, 'M2 -4Q1 -17 12 -23L10 -15L13 -17Q11 -7 2 -4Z', '#fffbe2', oak, 1.3)
    line(c, '#744620', 1.2, 0, 0, 9, -17)
    line(c, '#332519', 1.8, 0, 0, 2, -4)
  })
}

export function cradleMobile(c: Brush, t: number) {
  c.save()
  c.rotate(sin(t * 2.23) * 0.45)
  line(c, oak, 1.4, 0, 0, 0, 13)
  oval(c, 0, 7, 2.2, 2.2, '#f7ce54')
  path(c, 'M0 13C-6 7 -11 16 0 22C11 16 6 7 0 13Z', '#e55732', '#76301a', 1.2)
  oval(c, -2.9, 14.4, 1.25, 1.25, '#ffdfa3')
  c.restore()
}

export function gate(c: Brush, t: number) {
  const swing = 0.5 + 0.5 * sin(t * 1.68)
  const x = 14 - 6 * swing
  const y = 8 * swing - 1
  for (const h of [-8, -2]) {
    line(c, oak, 3.4, 0, h, x, h + y)
    line(c, '#da9754', 1.9, 0, h, x, h + y)
  }
  line(c, oak, 2.2, 0, -2, x, y - 8)
  for (const side of [0, 1]) {
    line(c, oak, 4, side * x, side * y - 11, side * x, side * y)
    line(c, '#f8bb75', 1.8, side * x, side * y - 10, side * x, side * y - 1)
  }
}
