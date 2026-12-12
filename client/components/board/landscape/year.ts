import type { SeasonId } from '../../../../shared/seasons/types'
import { publicAssetUrl } from '../../../utils/public-asset-url'
import { animateCanvas, bitmap, prepare } from './canvas'
import { glow, oval, randomSource, sin, type Brush } from './drawing'
import { at } from './effects'
import { ice, fishing } from './fishing'
import { animatePicture, panelSize, seasonPicture } from './season-pictures'
import type { Landscape } from './sites'

const size = { width: 743, height: 529 }

function atPond(c: Brush, paint: () => void) {
  at(c, 266, 135, () => {
    c.scale(0.8, 0.8)
    paint()
  })
}

function paintYear(c: Brush, style: Landscape, frozen: boolean, sprigs?: HTMLImageElement) {
  c.fillStyle = style === 'ink' ? '#f7ebcf' : '#fbf5e5'
  c.fillRect(0, 0, size.width, size.height)
  glow(c, 125, 60, 368, 275, '#adcdddcc')
  glow(c, 606, 60, 368, 275, '#c4d9a3cc')
  glow(c, 125, 469, 368, 275, '#edb889bf')
  glow(c, 606, 469, 368, 275, '#f5d77dbf')
  const random = randomSource(4173)
  c.fillStyle = '#6045260e'
  for (let i = 0; i < 6800; i++) {
    c.fillRect(random() * size.width, random() * size.height, 0.5 + 2 * random(), 0.7)
  }
  c.save()
  c.globalAlpha = style === 'ink' ? 0.86 : style === 'valley' ? 0.68 : 0.57
  atPond(c, () => ice(c, frozen))
  if (sprigs) {
    const unit = sprigs.naturalWidth / 3
    const row = { meadow: 0, valley: 1, ink: 2 }[style]
    const span = style === 'meadow' ? 104 : 95
    for (const [column, x, y] of [[0, 477, 135], [1, 477, 391], [2, 266, 391]]) {
      c.drawImage(sprigs, column * unit, row * unit, unit, unit, x - span / 2, y - span / 2, span, span)
    }
  }
  c.restore()
}

function yearLife(c: Brush, t: number, frozen: boolean) {
  c.clearRect(0, 0, size.width, size.height)
  if (!frozen) atPond(c, () => fishing(c, 2, t, { season: 'winter', frozen }, 'valley'))
  const age = (t * 0.21) % 1
  c.save()
  c.globalAlpha = sin(age * Math.PI) * 0.85
  oval(c, 497 + 8 * sin(age * 7), 147 + 44 * age, 5, 3, '#d89c8c', age * 6)
  c.restore()
}

export function mountSeasonLayer(
  layer: HTMLElement,
  scene: SeasonId | 'year',
  style: Landscape,
  paused: boolean,
  frozen = false,
) {
  const [base, overlay] = layer.querySelectorAll('canvas')
  const board = scene === 'year'
  const dimensions = board ? size : panelSize
  let disposed = false
  let brush: Brush | undefined
  const animation = animateCanvas(
    layer,
    (seconds) => {
      if (!brush) return
      if (board) yearLife(brush, seconds, frozen)
      else animatePicture(brush, scene, style, seconds)
    },
    paused,
  )
  const picture = board
    ? bitmap(publicAssetUrl('/assets/landscapes/sprigs.webp')).catch(() => undefined)
    : bitmap(publicAssetUrl(`/assets/landscapes/${style}-vignettes.webp`))
  void picture
    .then((image) => {
      if (disposed) return
      const surface = prepare(base, dimensions, 2)
      surface.imageSmoothingQuality = 'high'
      if (board) paintYear(surface, style, frozen, image)
      else if (image) seasonPicture(surface, image, scene)
      brush = prepare(overlay, dimensions, 1.5)
      animation.refresh()
      layer.dataset.landscape = style
      layer.dataset.art = scene
    })
    .catch(() => {
      if (!disposed) delete layer.dataset.art
    })
  return {
    pause: animation.pause,
    dispose() {
      disposed = true
      animation.dispose()
      delete layer.dataset.art
      delete layer.dataset.landscape
    },
  }
}
