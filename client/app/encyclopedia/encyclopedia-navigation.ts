import { useCallback, useEffect, useMemo, useState } from 'react'
import { encyclopediaEntryHref, readEncyclopediaEntry } from './encyclopedia-url'

export type EncyclopediaNavigation = Readonly<{
  selectedKey: string | null
  openEntry: (key: string) => void
  closeEntry: () => void
}>

export function useMemoryEncyclopediaNavigation(initialKey: string | null = null): EncyclopediaNavigation {
  const [selectedKey, setSelectedKey] = useState(initialKey)
  const closeEntry = useCallback(() => setSelectedKey(null), [])
  return useMemo(() => ({ selectedKey, openEntry: setSelectedKey, closeEntry }), [selectedKey, closeEntry])
}

const DETAIL_STATE_KEY = 'encyclopediaDetail'

const DOCUMENT_TOKEN = `${Date.now()}-${Math.random()}`

const detailToken = (): unknown => {
  const state: unknown = window.history.state
  return typeof state === 'object' && state !== null ? (state as Record<string, unknown>)[DETAIL_STATE_KEY] : undefined
}

export type EncyclopediaUrlNavigationOptions = {
  onCloseLanding?: () => void
}

export function useEncyclopediaUrlNavigation({ onCloseLanding }: EncyclopediaUrlNavigationOptions = {}): EncyclopediaNavigation {
  const [selectedKey, setSelectedKey] = useState(() => readEncyclopediaEntry(window.location.search))

  useEffect(() => {
    const syncFromUrl = () => setSelectedKey(readEncyclopediaEntry(window.location.search))
    window.addEventListener('popstate', syncFromUrl)
    return () => window.removeEventListener('popstate', syncFromUrl)
  }, [])

  const openEntry = useCallback((key: string) => {
    window.history.pushState({ [DETAIL_STATE_KEY]: DOCUMENT_TOKEN }, '', encyclopediaEntryHref(window.location, key))
    setSelectedKey(key)
  }, [])

  const closeEntry = useCallback(() => {
    setSelectedKey(null)
    const token = detailToken()
    if (token === DOCUMENT_TOKEN) {
      window.history.back()
      return
    }
    window.history.replaceState(null, '', encyclopediaEntryHref(window.location, null))
    if (token === undefined) onCloseLanding?.()
  }, [onCloseLanding])

  return useMemo(() => ({ selectedKey, openEntry, closeEntry }), [selectedKey, openEntry, closeEntry])
}
