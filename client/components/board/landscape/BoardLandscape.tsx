import { memo, useLayoutEffect, useRef } from 'react'
import { showFallback, useBoardPreferences } from './preferences'
import { sameScenery, sameStock, type Landscape, type MapPlan } from './sites'
import type { mountLandscape } from './renderer'
import './landscape.css'

type Scene = {
  style: Landscape
  paused: boolean
  plan: MapPlan
  view?: ReturnType<typeof mountLandscape>
}

function samePlan(a: MapPlan, b: MapPlan) {
  return sameScenery(a, b) && a.sites.every((p, i) =>
    p.disabled === b.sites[i].disabled && sameStock(p.stock, b.sites[i].stock),
  )
}

export const BoardLandscape = memo(function BoardLandscape(plan: MapPlan) {
  const layer = useRef<HTMLDivElement>(null)
  const current = useRef<Scene | null>(null)
  const { style, paused } = useBoardPreferences()

  useLayoutEffect(
    () => () => {
      current.current?.view?.dispose()
      current.current = null
    },
    [],
  )

  useLayoutEffect(() => {
    const node = layer.current
    if (!node || !window.requestAnimationFrame || !window.Path2D || !Image.prototype.decode) return
    const previous = current.current
    const sameBoard = previous !== null && sameScenery(previous.plan, plan)
    if (!sameBoard || (node.dataset.art !== style && !samePlan(previous.plan, plan))) delete node.dataset.art
    if (sameBoard && previous.style === style) {
      previous.view?.pause(paused)
      if (previous.plan !== plan) previous.view?.update(plan)
      previous.plan = plan
      previous.paused = paused
      return
    }
    previous?.view?.dispose()
    const scene: Scene = { style, paused, plan }
    current.current = scene
    void import('./renderer')
      .then(({ mountLandscape }) => {
        if (current.current === scene)
          scene.view = mountLandscape(
            node,
            scene.plan,
            style,
            scene.paused,
            showFallback,
            previous?.style === style ? previous.plan : undefined,
          )
      })
      .catch(() => {
        if (current.current === scene) delete node.dataset.art
      })
  }, [plan, style, paused])
  return (
    <div ref={layer} className="board-landscape" data-season={plan.season} aria-hidden="true">
      <canvas />
      <canvas />
    </div>
  )
}, samePlan)
