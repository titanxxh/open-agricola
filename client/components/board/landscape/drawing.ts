export type Brush = CanvasRenderingContext2D
export const tau = Math.PI * 2
export const { sin, cos, abs } = Math
export type Point = [number, number]

export function randomSource(seed: number) {
  let value = seed >>> 0
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value / 4294967296
  }
}

export function oval(c: Brush, x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, rx, ry, angle, 0, tau)
  c.fill()
}

export function glow(c: Brush, x: number, y: number, w: number, h: number, color: string) {
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  const fill = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  fill.addColorStop(0, color)
  fill.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = fill
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

export function line(c: Brush, color: string, width: number, x: number, y: number, x2: number, y2: number) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x2, y2)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}

export function path(c: Brush, d: string, fill: string | null, outline?: string, width = 1) {
  const shape = new Path2D(d)
  if (fill) {
    c.fillStyle = fill
    c.fill(shape)
  }
  if (outline) {
    c.strokeStyle = outline
    c.lineWidth = width
    c.stroke(shape)
  }
}

export function shadow(c: Brush, x: number, y: number, r: number) {
  glow(c, x + r * 0.14, y, r * 1.24, r * 0.41, '#2b3219b0')
}

export function fence(c: Brush, x: number, y: number, count: number, pitch: number, slope = 0) {
  for (let i = 0; i <= count; i++) {
    const u = x + pitch * i,
      v = y + slope * i
    if (i < count) {
      line(c, '#5335219e', 2.7, u, v + 1, u + pitch, v + slope + 1)
      for (const d of [3, 7]) {
        line(c, '#623713', 2.8, u, v - d, u + pitch, v + slope - d)
        line(c, '#dead6c', 1.6, u, v - d - 0.65, u + pitch, v + slope - d - 0.65)
      }
    }
    line(c, '#644220', 4, u, v, u, v - 10)
    line(c, '#c98a53', 2.2, u - 0.5, v - 0.8, u - 0.5, v - 10)
    oval(c, u, v - 10, 2, 1.1, '#ffe9ac')
  }
}

export function cottage(c: Brush, x: number, ground: number, w: number, tile: string, tall = false) {
  c.save()
  c.translate(x, ground)
  c.scale(w / 58, w / 58)
  shadow(c, 0, 0, 34)
  path(c, 'M-23 0L-23 -23L-10 -36H23V-2Z', '#e3b875', '#594322', 1.6)
  path(c, 'M-23 0L-23 -22L-10 -36L2 -21V0Z', '#fff3ce', '#795224', 1.4)
  path(c, 'M-10 -38L16 -39L29 -21H3Z', tile, '#4b3422', 2)
  path(c, 'M-27 -19L-10 -39L6 -18L2 -18L-10 -33L-24 -17Z', '#ce8240', '#553b23', 1.6)
  for (let i = 0; i < 4; i++) line(c, '#582f223d', 1.2, -6 + i * 3, -35 + i * 4, 18 + i * 3, -35 + i * 4)
  line(c, '#ffe4a2', 1.4, -10, -38, 15, -39)
  path(c, 'M9 -32V-44H15V-31Z', '#9c5532', '#563d2e', 1)
  line(c, '#ecc380', 1.8, 8, -44, 16, -44)
  for (const dx of [9, 18]) {
    c.fillStyle = '#714222'
    c.fillRect(dx - 3, -16, 6, 8)
    c.fillStyle = '#ffc04d'
    c.fillRect(dx - 2, -15, 3, 5)
  }
  path(c, 'M-15 0V-12Q-10 -19 -5 -12V0Z', '#664027', '#53311f')
  oval(c, -10, -23, 3, 3, '#514125')
  if (tall) {
    path(c, 'M-17 -36V-45H-5V-36Z', '#efd197', '#593e24')
    path(c, 'M-20 -44L-11 -55L-2 -44Z', '#5d7473', '#373f2f')
    oval(c, -11, -40, 2, 3, '#623d17')
  }
  c.restore()
}
