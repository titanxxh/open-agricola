import { line, oval, path, shadow, sin, type Brush } from './drawing'
import { at } from './effects'
import type { Cargo } from './gathering'

function sawnBoard(c: Brush) {
  path(c, 'M-21 0V-5L-16 -9H21V-4L16 0Z', '#a96228', '#482812', 1.6)
  path(c, 'M-20 -5L-16 -9H21L16 -5Z', '#ffcc7e')
  path(c, 'M16 -5L21 -9V-4L16 0Z', '#fadb94', '#623215', 0.9)
  line(c, '#f3ad57', 1.3, -19, -4, 15, -4)
  line(c, '#663012', 0.95, -16, -2, -3, -2.5)
  oval(c, 7, -2, 1.8, 0.85, '#733513')
}

function branches(c: Brush) {
  for (let i = -2; i <= 2; i++) {
    const base = 1.9 * i
    const tip = 3 * i
    const height = -22 + 4 * sin(i * 4)
    line(c, '#482b19', 3.5, base, 0, tip, height)
    line(c, i % 2 ? '#e6b771' : '#fff0c4', 1.9, base, -0.7, tip, height)
    line(c, '#60422c', 1.3, tip, height + 5, tip + Math.sign(i || 1) * 3, height + 1)
  }
  for (const h of [-10, -7]) {
    line(c, '#6b2716', 3.9, -6, h, 6, h - 1.6)
    line(c, '#ed6828', 1.6, -6, h - 0.5, 6, h - 2)
  }
  oval(c, 2, -8, 2.1, 2.1, '#f4c24b')
}

function mudBasket(c: Brush, fill: number) {
  path(c, 'M-10 -7L-7 1Q0 6 7 1L10 -7Z', '#bd752c', '#543215', 1.6)
  for (const x of [-6, -2, 2, 6]) line(c, '#704020', 1.25, x, -5, x * 0.75, 1.5)
  for (const y of [-4, -1]) {
    line(c, '#ffd277', 1.15, -8, y, 0, y + 2)
    line(c, '#ffc35a', 1.15, 0, y + 2, 8, y)
  }
  oval(c, 0, -7, 11, 4, '#583015')
  oval(c, 0, -7.6, 9.9, 3.16, '#ffd77a')
  oval(c, 0, -8, 8.3, 2.4, '#842d18')
  const clods = [
    [0, -8],
    [-4.5, -9],
    [4, -10],
    [-0.5, -13],
  ]
  for (let i = 0; i < fill; i++) {
    const [x, y] = clods[i]
    oval(c, x, y, 4, 3.8, '#812f17')
    oval(c, x, y - 1, 3.5, 2.8, '#db6535')
    oval(c, x - 0.7, y - 2, 2, 1, '#ffa55a')
  }
}

function limestone(c: Brush) {
  path(c, 'M-11 -6L-4 -12H11V-2L4 3H-11Z', '#bba887', '#4b3925', 1.5)
  path(c, 'M-11 -6L-4 -12H11L4 -6Z', '#fffae1')
  path(c, 'M4 -6L11 -12V-2L4 3Z', '#817868')
  line(c, '#f7e8c1', 1, -9, -4.6, 3, -4.6)
  line(c, '#fff3cf', 1, -9, -4, -9, 0.5)
  line(c, '#977d5c', 1.2, -5, 1, 1, 1)
}

type Progress = (index: number) => number

function raft(c: Brush, count: number, t: number, progress: Progress) {
  const columns = Math.min(8, count)
  const rows = Math.ceil(count / columns)
  const scale = Math.min(1, 59 / (columns * 7 + 19), 36 / (rows * 6 + 14))
  c.translate(1.7 * sin(t * 1.3), 1.16 * sin(t * 2))
  c.scale(scale, scale)
  c.rotate(0.036 * sin(t * 1.9))
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / columns)
    const length = Math.min(columns, count - row * columns)
    const x = ((i % columns) - (length - 1) / 2) * 7 - 8
    const y = -6 * row - sin(i * 3)
    at(c, x - (1 - progress(i)) * 22, y, () => {
      line(c, '#482613', 8.5, 0, 0, 16, -12)
      line(c, '#b66c36', 6.4, 0, -0.5, 16, -12.5)
      line(c, '#ffc265', 1.8, 1, -3, 15, -13.6)
      oval(c, 0, 0, 4.3, 3.5, '#4c2615')
      oval(c, 0, 0, 3.1, 2.6, '#ffdd93')
      oval(c, 0, 0, 1.4, 1.2, '#ac662c')
    })
    if (i % columns === length - 1 && length > 1) {
      for (const d of [5, 13]) {
        const left = x - (length - 1) * 7 + d - 3
        const right = x + d + 2
        const top = -row * 6 - d * 0.75 - 3.5
        line(c, '#5d361b', 3, left, top, right, top)
        line(c, '#f6cf86', 1.5, left, top - 0.3, right, top - 0.3)
      }
    }
  }
}

const bundles = {
  boards: { pitch: 44, step: 6.4, height: 11, draw: sawnBoard },
  branches: { pitch: 14, step: 13, height: 29, draw: branches },
  baskets: { pitch: 20, step: 13, height: 19, draw: mudBasket },
  blocks: { pitch: 19, step: 10, height: 17, draw: limestone },
}

export function paintBundle(c: Brush, kind: Cargo, amount: number, t: number, progress: Progress) {
  const count = Math.min(56, amount)
  if (kind === 'raft') {
    raft(c, count, t, progress)
    return true
  }
  if (kind === 'logs' || kind === 'rocks' || kind === 'bricks') return false
  const { pitch, step, height, draw } = bundles[kind]
  const capacity = kind === 'baskets' ? 4 : 1
  const units = Math.ceil(count / capacity)
  const columns = kind === 'boards' ? Math.ceil(units / 7) : Math.ceil(Math.sqrt(units * 1.2))
  const rows = Math.ceil(units / columns)
  const scale = Math.min(1, 58 / (columns * pitch + 4), 32 / ((rows - 1) * step + height))
  c.scale(scale, scale)
  shadow(c, 0, 3, pitch * columns * 0.59)
  for (let slot = 0; slot < units; slot++) {
    const i = kind === 'branches' || kind === 'baskets' ? units - slot - 1 : slot
    const row = Math.floor(i / columns)
    const length = Math.min(columns, units - row * columns)
    const offset = (i % columns) - (length - 1) / 2
    const x = offset * pitch + (row % 2 ? 1.5 : -1.5)
    const fill = Math.min(capacity, count - i * capacity)
    const lift = (1 - progress(i * capacity + fill - 1)) ** 2
    at(c, x, -row * step - (fill > 1 ? 4 : 16) * lift, () => {
      if (kind === 'branches') c.rotate(offset * 0.11 + 0.075 * sin(t * 2.1 + i * 0.7))
      if (kind === 'boards') c.rotate(row % 2 ? 0.04 : -0.03)
      draw(c, fill)
    })
  }
  return true
}
