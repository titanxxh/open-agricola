import type { SeasonId } from '../../../../shared/seasons/types'
import { publicAssetUrl } from '../../../utils/public-asset-url'
import { animateCanvas, bitmap, prepare } from './canvas'
import { calendar, calendarSize, type CalendarLayout } from './calendar'
import type { Brush } from './drawing'
import { animatePicture, panelSize, seasonPicture } from './season-pictures'
import type { Landscape } from './sites'

export function mountSeasonLayer(
  layer: HTMLElement,
  scene: SeasonId | 'year',
  style: Landscape,
  paused: boolean,
  layout: CalendarLayout,
) {
  const [base, overlay] = layer.querySelectorAll('canvas')
  const board = scene === 'year'
  const dimensions = board ? calendarSize : panelSize
  let disposed = false
  let draw: ((seconds: number) => void) | undefined
  const animation = animateCanvas(layer, seconds => draw?.(seconds), paused)
  const picture = board
    ? calendar(style, layout)
    : bitmap(publicAssetUrl(`/assets/landscapes/${style}-vignettes.webp`)).then((image) => ({
        paint: (c: Brush) => seasonPicture(c, image, scene),
        animate: (c: Brush, t: number) => animatePicture(c, scene, style, t),
      }))
  void picture
    .then(({ paint, animate }) => {
      if (disposed) return
      const surface = prepare(base, dimensions, 2)
      surface.imageSmoothingQuality = 'high'
      paint(surface)
      const brush = prepare(overlay, dimensions, 1.5)
      draw = (seconds) => animate(brush, seconds)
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
