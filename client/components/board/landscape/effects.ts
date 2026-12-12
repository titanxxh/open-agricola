import { cos, line, oval, path, sin, tau, type Brush } from './drawing'

export function smoke(c: Brush, x: number, y: number, t: number, amount = 1) {
  c.save()
  for (let i = 0; i < 6; i++) {
    const f = (t * 0.39 + i / 6) % 1
    const dx = f * (12 + 5 * sin(6 * f - t * 2))
    c.globalAlpha = (1 - f) * 0.71 * amount
    oval(c, x + dx, y - f * 31, 1.6 + f * 8, 2 + f * 6, '#fff7d9')
  }
  c.restore()
}

export function embers(c: Brush, t: number, count: number, reach: number, color = '#fff5ac') {
  for (let i = 0; i < count; i++) {
    const p = (t + i * 0.31) % 1
    oval(c, cos(i * 14) * p * reach, -p * reach * (1 + sin(i * 3) * 0.4), 1.8 * (1 - p), 2.5 * (1 - p), color)
  }
}

export function swing(c: Brush, t: number, miner = false) {
  const swing = Math.pow(0.5 + 0.5 * cos(t * 4), 2)
  oval(c, 1, 6, 12, 3, '#562e1869')
  c.save()
  c.rotate(0.45 - swing * 1.61)
  line(c, '#42260f', 4, -5, 6, 6, -10)
  line(c, '#d39143', 2.3, -5, 6, 6, -10)
  c.translate(6, -10)
  c.rotate(0.57)
  if (miner) {
    path(c, 'M-12 3Q-1 -7 11 2L9 4Q-2 -1 -12 4Z', '#cbc9b7', '#4a3727', 1.1)
  } else {
    path(c, 'M-8 -4H6V4H-8L-6 1Z', '#545b62', '#3e281d', 1.3)
    line(c, '#c6c6bd', 1.4, -6, -2, 5, -2)
  }
  c.restore()
  const p = ((t * 4) / tau) % 1
  if (p < 0.34) {
    c.save()
    c.translate(-9, -2)
    embers(c, p * 2.8, 6, 12, miner ? '#f4e7c3' : '#ffe765')
    c.restore()
  }
}

export function book(c: Brush, t: number) {
  const p = (t * 1.1) % 1
  const turn = cos(p * Math.PI)
  c.save()
  c.rotate(-0.09)
  path(c, 'M-14 -5Q-8 -8 0 -4Q8 -8 14 -5V7Q7 6 0 10Q-7 6 -14 7Z', '#784431', '#452519', 1)
  path(c, 'M-13 -7Q-8 -9 0 -5Q7 -9 13 -7V5Q7 4 0 8Q-6 4 -13 5Z', '#fff0c0', '#9f5a21', 0.85)
  for (const k of [-1, 1]) {
    for (let j = 0; j < 3; j++) line(c, '#bd955a', 0.9, 3 * k, 3 * j - 3, 10 * k, 3 * j - 4)
  }
  c.beginPath()
  c.moveTo(0, -5)
  c.quadraticCurveTo(2 * turn, -10 - sin(p * Math.PI) * 6, 12 * turn, -7 - sin(p * Math.PI) * 5)
  c.lineTo(12 * turn, 4 - sin(p * Math.PI) * 5)
  c.lineTo(0, 8)
  c.fillStyle = '#fff9d5'
  c.fill()
  c.strokeStyle = '#976732'
  c.lineWidth = 0.8
  c.stroke()
  line(c, '#b43a20', 1.6, 1, 5, 1, 11)
  c.restore()
}

export function pennant(c: Brush, t: number, color: string) {
  line(c, '#71471f', 1.9, 0, 8, 0, -9)
  oval(c, 0, -10, 2, 2, '#ffc446')
  const y = 5 * sin(t * 4)
  const end = 4.2 * sin(t * 4 - 1.8)
  path(
    c,
    'M1 -8Q8 ' + (y - 9) + ' 21 ' + (end - 7) + 'L16 ' + (end - 3) + 'L20 ' + (end + 2) + 'Q11 ' + y + ' 1 2Z',
    color,
    '#773514',
    0.9,
  )
}

export function juggle(c: Brush, t: number) {
  for (let i = 0; i < 3; i++) {
    const age = (t * 0.66 + i / 3) % 1
    const x = (age - 0.5) * 26
    const y = -4 * age * (1 - age) * 21 + sin(i * 9) * 3
    oval(c, x, y, 4, 4, '#804025')
    oval(c, x, y, 3.1, 3.1, ['#eb513a', '#81e2ed', '#fdd534'][i])
    oval(c, x - 1, y - 1.5, 0.8, 1.1, '#ffefb2')
  }
}

export function grass(c: Brush, t: number, winter: boolean) {
  for (let i = 0; i < 7; i++) {
    const x = 2.6 * (i - 3)
    const lean = 0.52 * sin(t * 2.15 + i * 0.17) + x * 0.08
    const h = 5.3 + 2 * cos(i * 4)
    const tip = x + h * sin(lean)
    oval(c, tip, -h * cos(lean), 1.6, h, winter ? '#95805f' : '#567127', lean)
    oval(c, tip - 0.6, -h * cos(lean) - 1, 0.95, h * 0.84, winter ? '#fff8df' : '#c3cf49', lean)
  }
}

export function steam(c: Brush, t: number) {
  c.save()
  for (let i = 0; i < 3; i++) {
    const rise = (0.54 * t + i / 3) % 1
    c.globalAlpha = sin(rise * Math.PI) * 0.91
    const x = (i - 1) * 4 + 2.8 * sin(t * 2.6 + i)
    const y = -2 - 15 * rise
    c.beginPath()
    c.moveTo(x, y)
    c.bezierCurveTo(x - 4, y - 4, x + 3, y - 6, x + 1, y - 10)
    c.lineWidth = 3.3
    c.strokeStyle = '#8b541f55'
    c.stroke()
    c.lineWidth = 1.9
    c.strokeStyle = '#fffde4'
    c.stroke()
  }
  c.restore()
}

export function scatter(c: Brush, t: number, material: 'grain' | 'earth' | 'wood') {
  const grain = material === 'grain'
  const tones = {
    grain: ['#ffce48', '#fff1a2'],
    earth: ['#cd7840', '#ecac63'],
    wood: ['#d89730', '#ffe4a1'],
  }[material]
  for (let i = 0; i < 13; i++) {
    const f = (t * 1.3 + i * 0.021) % 1
    const x = f * (grain ? 22 + 13 * cos(i) : 21 * cos(i * 2))
    const y = f * f * (grain ? 30 : 13) - f * (1 - f) * (43 + 32 * sin(i * 12))
    const k = sin(f * Math.PI) ** 0.52
    const r = grain ? 1.5 : 2.1
    oval(c, x, y, k * (r + 0.7), k * (r + 0.1), '#492d16', i + f * 5)
    oval(c, x, y - 0.45, k * r, k * (r - 0.5), tones[i % 2], i + f * 5)
  }
}

export function wheat(c: Brush, t: number, reeds: boolean) {
  for (let i = 0; i < 7; i++) {
    const x = i * 3 - 9
    const h = 10 + 4 * sin(i * 7) + (i % 3) * 2
    const drift = 3.8 * sin(t * 2.8 + i * 0.26) + 0.34 * x
    line(c, reeds ? '#456029' : '#ab6922', 1.7, x, 0, x + drift, -h)
    oval(c, x + drift, -h, 2.1, 5.8, reeds ? '#814722' : '#dda531', drift / h)
    oval(c, x + drift - 0.6, -h - 0.5, 1.2, 4.8, reeds ? '#c88136' : '#ffe679', drift / h)
  }
}

export function leafFall(c: Brush, t: number) {
  for (let i = 0; i < 5; i++) {
    const p = (t * 0.36 + i * 0.23) % 1
    const x = sin(i * 2.7) * 16 + p * 9 + 4 * sin(p * tau + i)
    const y = p * 44 - 22
    const a = p * 6 + cos(i)
    const k = sin(p * Math.PI)
    oval(c, x, y, 2.8 * k, 4.4 * k, '#683c1a87', a)
    oval(c, x, y - 0.7, 2.4 * k, 4 * k, i % 2 ? '#f6c343' : '#ef792f', a)
  }
}

export function mill(c: Brush, t: number) {
  c.rotate(t * 0.55)
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2)
    line(c, '#543627', 3.4, 0, 0, 0, -42)
    path(c, 'M1 -12L10 -38L0 -40Z', '#fff0b5', '#784522', 1.2)
    for (let j = 0; j < 4; j++) line(c, '#b68145', 1, 0, -19 - j * 5, 3 + j * 2, -18 - j * 5)
  }
  oval(c, 0, 0, 5.8, 5.8, '#58321e')
  oval(c, -0.5, -0.4, 3, 3, '#d3aa67')
}

export function at(c: Brush, x: number, y: number, paint: () => void) {
  c.save()
  c.translate(x, y)
  paint()
  c.restore()
}

export function fire(c: Brush, t: number) {
  const color = ['#ee631a', '#ff9821', '#fff397']
  for (let i = -2; i <= 2; i++) {
    const k = 1 + sin(6 * t + i * 1.3) * 0.32 + cos(11 * t + i) * 0.18
    c.save()
    c.translate(i * 3.1, 0)
    c.transform(1, 0, cos(t * 4.4 + i) * 0.24, k * (1.1 - i * i * 0.12), 0, 0)
    for (const fill of color) {
      path(c, 'M-3 0C-8 -6 0 -10 -1 -16Q5 -9 3 0Z', fill)
      c.scale(0.68, 0.68)
    }
    c.restore()
  }
  embers(c, t, 8, 24, '#ffdf6c')
}
