import type { SeasonId } from '../../../../shared/seasons/types'
import { fence, glow, oval, path, sin, type Brush } from './drawing'
import type { Landscape } from './sites'

export const panelSize = { width: 240, height: 100 }
const panels = { winter: 0, spring: 1, autumn: 2, summer: 3 }

function setting(c: Brush, season: SeasonId) {
  c.save()
  if (season === 'spring' || season === 'autumn') {
    const spring = season === 'spring'
    glow(c, 120, 40, 171, 75, spring ? '#8fcfefbd' : '#ffca79bb')
    path(c, 'M0 63Q53 30 151 61T240 51V96H0Z', spring ? '#90b86b85' : '#db93436b')
    path(c, 'M0 73Q119 82 240 54V99H0Z', spring ? '#97bc4c98' : '#daa04496')
    c.globalAlpha = 0.52
    fence(c, 0, 72, 5, 12, -1.1)
    fence(c, 181, 71, 5, 12, -1.9)
  } else {
    glow(c, 120, 47, 172, 89, season === 'winter' ? '#f5bf66ef' : '#ffdb83dd')
    path(c, 'M0 66Q120 55 240 65V98H0Z', '#b9713144')
    path(c, 'M0 77Q72 68 240 75M0 90Q166 83 240 89', null, '#93512342', 1.3)
  }
  c.globalCompositeOperation = 'destination-in'
  const fade = c.createLinearGradient(0, 0, 0, panelSize.height)
  fade.addColorStop(0, 'transparent')
  fade.addColorStop(0.35, 'black')
  fade.addColorStop(0.75, 'black')
  fade.addColorStop(1, 'transparent')
  c.fillStyle = fade
  c.fillRect(0, 0, panelSize.width, panelSize.height)
  c.restore()
}

export function seasonPicture(c: Brush, sheet: HTMLImageElement, season: SeasonId) {
  setting(c, season)
  const w = sheet.naturalWidth / 2
  const h = sheet.naturalHeight / 2
  const frame = panels[season]
  c.drawImage(sheet, (frame % 2) * w, Math.floor(frame / 2) * h, w, h, 0, 0, panelSize.width, panelSize.height)
}

const details = {
  meadow: { candles: [[115, 65], [134, 65]], bloom: 180, wheat: 174, bread: 123 },
  valley: { candles: [[126, 32]], bloom: 66, wheat: 171, bread: 121 },
  ink: { candles: [[124, 73]], bloom: 174, wheat: 197, bread: 166 },
} as const

function steam(c: Brush, x: number, y: number, time: number) {
  for (let i = 0; i < 2; i++) {
    const age = (time * 0.38 + i * 0.5) % 1
    const u = x + (i ? 6 : -5) + 3 * sin(age * 5 + i)
    const v = y - age * 25
    c.globalAlpha = sin(Math.PI * age) * 0.62
    c.beginPath()
    c.moveTo(u, v)
    c.bezierCurveTo(u + 6, v - 5, u - 6, v - 8, u + 1, v - 15)
    c.strokeStyle = '#aa8465'
    c.lineWidth = 2.3 - age
    c.stroke()
  }
}

export function animatePicture(c: Brush, scene: SeasonId, style: Landscape, t: number) {
  c.clearRect(0, 0, panelSize.width, panelSize.height)
  const { candles, bloom, wheat, bread } = details[style]
  c.save()
  if (scene === 'winter') {
    for (const [x, y] of candles) {
      const flame = sin(4 * t + x) + 0.4 * sin(9 * t)
      glow(c, x, y, 24 + 4 * flame, 23 + 5 * flame, '#ffd646bb')
      oval(c, x, y - flame, 2.1, 5 + flame, '#fffadc', 0.18 * flame)
    }
  } else if (scene === 'spring') {
    for (let i = 0; i < 2; i++) {
      const age = (t * 0.24 + i * 0.5) % 1
      c.globalAlpha = sin(age * Math.PI)
      oval(c, bloom - 18 * age + 7 * sin(age * 8), 16 + age * 64, 4, 2.5, '#e88a7e', age * 8)
    }
  } else if (scene === 'autumn') {
    for (let i = 0; i < 3; i++) {
      const age = (t * 0.39 + i / 3) % 1
      c.globalAlpha = sin(age * Math.PI)
      oval(c, wheat + 4 * i + 12 * age, (style === 'valley' ? 47 : 24) + age * 38, 3.4, 1.65, '#cf8e38', 5 * age + i)
    }
  } else {
    steam(c, bread, style === 'meadow' ? 58 : 39, t)
  }
  c.restore()
}
