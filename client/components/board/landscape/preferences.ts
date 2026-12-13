import { useSyncExternalStore } from 'react'
import { landscapes, type Landscape } from './sites'

type Options = { style: Landscape; paused?: boolean }
const key = 'open-agricola-action-board'
const defaults: Options = { style: 'meadow' }

function read(): Options {
  try {
    const data: Partial<Options> | null = JSON.parse(localStorage.getItem(key) ?? 'null')
    return {
      style: typeof data?.style === 'string' && Object.hasOwn(landscapes, data.style) ? data.style : defaults.style,
      paused: typeof data?.paused === 'boolean' ? data.paused : undefined,
    }
  } catch {
    return defaults
  }
}

let current = read()
const observers = new Set<() => void>()
const media = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')

function update(value: Options) {
  current = value
  for (const notify of observers) notify()
}

function onStorage(e: StorageEvent) {
  if (e.key === key || !e.key) update(read())
}

function onMotionChange() {
  if (current.paused === undefined) update({ ...current })
}

function subscribe(notify: () => void) {
  if (!observers.size) {
    current = read()
    window.addEventListener('storage', onStorage)
    if (media) media.addEventListener?.('change', onMotionChange)
  }
  observers.add(notify)
  return () => {
    observers.delete(notify)
    if (observers.size === 0) {
      window.removeEventListener('storage', onStorage)
      if (media) media.removeEventListener?.('change', onMotionChange)
    }
  }
}

export function showFallback(unavailable: Landscape) {
  if (unavailable !== 'meadow' && current.style === unavailable) update({ ...current, style: 'meadow' })
}

export function setBoardPreferences(patch: Partial<Options>) {
  update({ ...current, ...patch })
  try {
    localStorage.setItem(key, JSON.stringify({ ...read(), ...patch }))
  } catch {}
}

export function useBoardPreferences() {
  const options = useSyncExternalStore(
    subscribe,
    () => current,
    () => defaults,
  )
  return { style: options.style, paused: options.paused ?? (media ? media.matches : false) }
}
