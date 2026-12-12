import { useLayoutEffect, useRef } from 'react'
import type { SeasonId } from '../../../../shared/seasons/types'
import { useBoardPreferences } from './preferences'
import type { mountSeasonLayer } from './year'

function useSeasonLayer<T extends HTMLElement>(scene: SeasonId | 'year', frozen = false, disabled = false) {
  const layer = useRef<T>(null)
  const view = useRef<ReturnType<typeof mountSeasonLayer> | null>(null)
  const { style, paused: pauseBoard } = useBoardPreferences()
  const paused = pauseBoard || disabled
  const pause = useRef(paused)
  useLayoutEffect(() => {
    pause.current = paused
    view.current?.pause(paused)
  }, [paused])

  useLayoutEffect(() => {
    const node = layer.current
    if (!node || !window.requestAnimationFrame || !window.Path2D || !Image.prototype.decode) return
    let disposed = false
    void import('./year')
      .then(({ mountSeasonLayer }) => {
        if (!disposed) view.current = mountSeasonLayer(node, scene, style, pause.current, frozen)
      })
      .catch(() => {
        if (!disposed) delete node.dataset.art
      })
    return () => {
      disposed = true
      view.current?.dispose()
      view.current = null
    }
  }, [scene, style, frozen])
  return layer
}

export function SeasonLandscape({ frozen }: { frozen: boolean }) {
  const layer = useSeasonLayer<HTMLDivElement>('year', frozen)
  return (
    <div className="season-landscape" ref={layer} aria-hidden="true">
      <canvas />
      <canvas />
    </div>
  )
}

export function SeasonIllustration({ season, disabled }: { season: SeasonId; disabled: boolean }) {
  const layer = useSeasonLayer<HTMLSpanElement>(season, false, disabled)
  return (
    <span ref={layer} className="seasons-board__illustration" data-scene={season} aria-hidden="true">
      <canvas />
      <canvas />
    </span>
  )
}
