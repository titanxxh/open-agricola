import { abs, cos, line, oval, path, sin, tau, type Brush } from './drawing'

const ink = '#513c25'

export type Animal = 'sheep' | 'cattle' | 'boar'

export function livestock(c: Brush, type: Animal, t: number, lane: number, size: number, side = 1) {
  const sheep = type === 'sheep',
    cow = type === 'cattle'
  const fur = sheep ? '#fff5db' : cow ? '#c66730' : '#865233'
  const face = sheep ? '#685748' : cow ? '#ffd9ae' : '#e3a16c'
  const walk = sin(t * 0.78)
  const speed = abs(cos(t * 0.78))
  const pace = walk * 12
  c.save()
  c.translate(walk * lane, 0)
  c.scale(size * side * (cos(t * 0.78) > 0 ? 1 : -1), size)
  oval(c, 2, 8, 14, 3.6, '#362c1f66')
  for (let i = 0; i < 4; i++) {
    const dx = i % 2 ? -6 : 6
    const stride = sin(pace + (i === 1 || i === 2 ? Math.PI : 0))
    const foot = dx + stride * 2.4 + (i < 2 ? -1 : 2)
    const h = 7 - 2 * Math.max(0, cos(pace) * (i === 1 || i === 2 ? 1 : -1)) * speed
    line(c, ink, 2.6, dx, 0, foot, h)
    line(c, i < 2 ? '#966945' : '#ffe5b7', 1.7, dx, 1, foot, h - 1.4)
  }
  c.translate(0, -abs(sin(pace)) * speed * 1.5)
  line(c, ink, 1.8, -7, -4, -13, -5 + sin(4 * t) * 3)
  oval(c, 0, -2.8, 11, 7.3, ink)
  oval(c, 0, -3.2, 10.3, 6.6, fur)
  if (sheep) {
    for (let i = 0; i < 9; i++) {
      const a = (tau * i) / 9
      oval(c, cos(a) * 7.2, sin(a) * 4.1 - 3, 3.9, 3.3, i < 4 ? '#ebd5a8' : '#fff9dd')
    }
    oval(c, -2, -4, 7, 5, '#ffffed')
  } else if (cow) {
    oval(c, -4, -4, 4, 5.3, '#fff0c8', 0.44)
    oval(c, 4, -6, 3.2, 3.5, '#fff0c8', -0.3)
  } else {
    path(c, 'M-7 -8L-3 -11L-3 -9L2 -11L8 -7L7 -5L0 -7Z', '#4a3428')
    line(c, '#b98450', 1, -7, -5, -3, -7)
  }
  c.translate(7, -5)
  c.rotate((1 - speed) * 1.16 + 0.09 * sin(3.7 * t))
  oval(c, 3, 0, 5.4, 5.8, ink)
  oval(c, 3, 0, 4.75, 5.1, sheep ? face : fur)
  oval(c, 0, -3, 3.6, 1.9, ink, 0.36 + 0.28 * sin(4 * t))
  if (cow) {
    path(c, 'M1 -4Q-2 -4 -2 -9Q1 -6 4 -5Z', '#fff5cb', ink, 0.65)
    oval(c, 6, 2.6, 4, 2.8, face)
  } else if (sheep) oval(c, 2, -4.6, 4.3, 2.3, '#fff5d2')
  else {
    path(c, 'M0 -3L-1 -9L5 -5Z', '#58311e')
    oval(c, 7, 2, 3.6, 2.3, face)
  }
  oval(c, 5, -1, 1.1, 1.2, '#211a15')
  oval(c, 5.3, -1.5, 0.38, 0.42, '#fff')
  oval(c, 7.5, 2.5, 0.6, 0.55, ink)
  c.restore()
}

export function stork(c: Brush, t: number) {
  const phase = (t % 16) / 16
  const flight = Math.min(phase * 3.6, 1)
  const lift = sin(flight * Math.PI) ** 2
  const reach = sin(tau * flight)
  const nod = (1 - lift) * (0.5 + 0.5 * sin(t * 2.1)) ** 3
  c.save()
  c.translate(-5 + 19 * reach, 5 - lift * 28 + 0.65 * sin(t * 2.5))
  c.scale(cos(tau * flight) < 0 ? -1 : 1, 1)
  for (const foot of [-2, 2]) {
    line(c, '#b64b23', 1.3, foot, 2, foot - lift * 11, 10 - lift * 7)
  }
  oval(c, 0, 0, 7.6, 4.6, ink)
  oval(c, 0, 0, 6.8, 3.9, '#fffdf4')
  const x = 7 + lift * 3 + nod * 2
  const y = -9 + lift * 5 + nod * 5
  line(c, ink, 4, 4, 0, x, y)
  line(c, '#fffdf4', 2.7, 4, 0, x, y)
  line(c, '#ce5823', 1.9, x, y, x + 9 - nod * 4, y + 3 + nod * 6)
  oval(c, x, y, 3, 2.7, ink)
  oval(c, x, y, 2.4, 2, '#fffdf4')
  oval(c, x + 0.8, y - 0.4, 0.85, 0.85, '#1b1d21')
  c.rotate(lift * (0.6 + 0.7 * sin(t * 8)))
  path(c, 'M2 1Q-2 -6 -11 0L-7 2Q-1 4 2 1Z', '#383840', ink, 0.75)
  oval(c, -2, -0.6, 4.4, 2.2, '#e4e2d5', 0.21)
  c.restore()
}

export function butterfly(c: Brush, t: number, span: number, color: string) {
  const angle = 0.2 + 0.8 * cos(t * 1.8)
  c.save()
  c.translate(sin(t) * span, cos(2 * t) * 6 + sin(5 * t) * 2)
  c.rotate(angle)
  const wing = 0.9 + abs(sin(11 * t)) * 4.2
  for (const d of [-1, 1]) {
    oval(c, d * wing * 0.7, -1, wing, 3.9, ink, d * 0.64)
    oval(c, d * wing * 0.65, -1, wing * 0.8, 3.1, color, d * 0.64)
    oval(c, d * wing * 0.58, 2.4, wing * 0.62, 2.7, color, -d * 0.4)
  }
  line(c, ink, 1.3, 0, -3, 0, 3)
  c.restore()
}

export function ripples(c: Brush, t: number, r: number) {
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.62 + i / 3) % 1
    c.beginPath()
    c.ellipse(0, 1, 2 + p * r, 1 + p * r * 0.36, 0, 0.27 + i, 4.2 + i)
    c.strokeStyle = 'rgba(247,255,238,' + (1 - p) * 0.9 + ')'
    c.lineWidth = 1.5
    c.stroke()
  }
}

export function jumpFish(c: Brush, t: number) {
  const age = (t % 3.6) / 1.15
  ripples(c, t, 21)
  if (age < 1) {
    c.save()
    c.translate(31 * age - 16, -22 * 4 * age * (1 - age))
    c.rotate(Math.atan2(88 * (2 * age - 1), 31))
    path(c, 'M-6 0L-12 -5L-11 5Z', '#da792c', ink, 0.75)
    oval(c, 0, 0, 7.6, 4.4, '#195e68')
    oval(c, 0, 0.45, 7, 3.4, '#68cfc4')
    oval(c, -0.2, 1.5, 6, 2.1, '#ffebc3')
    oval(c, 4.4, -1, 1.2, 1.2, '#242c2b')
    c.restore()
  }
  if (age >= 1 && age < 1.42) {
    const k = (age - 1) / 0.42
    for (let i = -3; i <= 3; i++) {
      oval(c, 14 + i * k * 5, -(1 - k) * k * (33 + (i % 2) * 17), 1.4, 2, '#e1fffb')
    }
  }
}
