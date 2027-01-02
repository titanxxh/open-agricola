import { publicAssetUrl } from '../../../utils/public-asset-url'
import { animateCanvas, bitmap, prepare } from './canvas'
import { dressBoard, type SeasonArt } from './seasonal'
import { fishingBank } from './fishing'
import { paintInk } from './ink'
import { paintMeadow } from './meadow'
import { paintValley } from './valley'
import { paintDisabled, paintLife } from './life'
import { arrivals, arrivalDuration } from './stock'
import { isTall, sameStock, type Landscape, type MapPlan, type Rect } from './sites'

const image = (file: string) => bitmap(publicAssetUrl('/assets/' + file))

async function background(plan: MapPlan, style: Landscape) {
  if (style === 'ink') {
    const [actions, countryside, homesteads] = await Promise.all([
      image('landscapes/ink-actions.webp'),
      image('landscapes/ink-countryside.webp'),
      image('landscapes/ink-homesteads.webp'),
    ])
    return {
      homesteads,
      paint: (c: CanvasRenderingContext2D, art: SeasonArt) =>
        paintInk(c, plan, { actions, countryside, homesteads, ...art }),
    }
  }
  if (style === 'valley') {
    const [buildings, scenery] = await Promise.all([
      image('landscapes/buildings.webp'),
      image('landscapes/scenery.webp'),
    ])
    return {
      paint: (c: CanvasRenderingContext2D, art: SeasonArt) =>
        paintValley(c, plan, { buildings, scenery, ...art }),
    }
  }
  const [ground, main, rounds, side] = await Promise.all([
    image('revised/background.jpg'),
    image('revised/central.png'),
    image('revised/actions_background.png'),
    plan.count >= 3 ? image(plan.count === 3 ? 'revised/left_3p.png' : 'revised/left_4p.png') : undefined,
  ])
  return {
    paint: (c: CanvasRenderingContext2D, art: SeasonArt) =>
      paintMeadow(c, plan, { ground, main, rounds, side, ...art }),
  }
}

export function mountLandscape(
  layer: HTMLElement,
  plan: MapPlan,
  style: Landscape,
  initiallyPaused: boolean,
  onUnavailable?: (style: Landscape) => void,
  previous?: MapPlan,
) {
  const [base, overlay] = layer.querySelectorAll('canvas')
  let disposed = false
  let brush: CanvasRenderingContext2D | undefined
  let repaint: (() => void) | undefined
  let stillAreas: Rect[] = []
  let homesteads: HTMLImageElement | undefined
  let time = 0
  let paused = initiallyPaused
  let additions = paused ? undefined : arrivals(previous, plan, time)
  const animation = animateCanvas(
    layer,
    (seconds) => {
      time = seconds
      if (additions && time - additions.start >= arrivalDuration) additions = undefined
      if (brush) paintLife(brush, plan, style, seconds, stillAreas, homesteads, additions)
    },
    paused,
  )

  async function start() {
    const snow = plan.season === 'winter'
    const [art, seasons, winter, sites, woods, places, meal, cultivation, waterworks, infirmary] = await Promise.all([
      background(plan, style),
      plan.season ? image('landscapes/seasons.webp').catch(() => undefined) : undefined,
      snow ? image('landscapes/winter.webp').catch(() => undefined) : undefined,
      image('landscapes/' + style + '-sites.webp').catch(() => undefined),
      plan.season === 'spring' || plan.season === 'autumn'
        ? image('landscapes/' + style + '-woods.webp').catch(() => undefined)
        : undefined,
      image(`landscapes/${style}-places${snow ? '-winter' : ''}.webp`).catch(() => undefined),
      plan.sites.some(site => site.id === 'day-laborer')
        ? image('landscapes/meal.webp').catch(() => undefined)
        : undefined,
      style === 'valley' && plan.sites.some(site => site.id === 'cultivation')
        ? image('landscapes/valley-cultivation.webp').catch(() => undefined)
        : undefined,
      plan.sites.some(site => site.id === 'irrigation')
        ? image(`landscapes/${style}-irrigation.webp`).catch(() => undefined)
        : undefined,
      plan.sites.some(isTall)
        ? image(`landscapes/${style}-infirmary.webp`).catch(() => undefined)
        : undefined,
    ])
    if (disposed) return
    const density = Math.min(2, Math.max(1.25, window.devicePixelRatio || 1))
    const surface = prepare(document.createElement('canvas'), plan, density)
    surface.imageSmoothingQuality = 'high'
    art.paint(surface, { season: plan.season, seasons, winter, sites, woods, places, meal, cultivation, waterworks, infirmary })
    dressBoard(surface, plan, style, seasons)
    fishingBank(surface, plan, style, seasons)
    homesteads = art.homesteads
    const still = prepare(base, plan, density)
    repaint = () => {
      still.clearRect(0, 0, plan.width, plan.height)
      still.drawImage(surface.canvas, 0, 0, plan.width, plan.height)
      stillAreas = paintDisabled(still, plan, style, homesteads)
    }
    repaint()
    brush = prepare(overlay, plan, Math.min(density, 1.5))
    animation.refresh()
    layer.dataset.art = style
  }
  void start().catch(() => {
    if (disposed) return
    delete layer.dataset.art
    onUnavailable?.(style)
  })
  return {
    pause(value: boolean) {
      paused = value
      animation.pause(paused)
      if (paused && additions) {
        additions = undefined
        if (brush) animation.refresh()
      }
    },
    update(next: MapPlan) {
      additions = paused ? undefined : arrivals(plan, next, time)
      const redraw = next.sites.some((p, i) => {
        const before = plan.sites[i]
        return !before || p.disabled !== before.disabled || (p.disabled && !sameStock(p.stock, before.stock))
      })
      plan = next
      if (redraw) repaint?.()
      if (brush) animation.refresh()
    },
    dispose() {
      disposed = true
      animation.dispose()
    },
  }
}
