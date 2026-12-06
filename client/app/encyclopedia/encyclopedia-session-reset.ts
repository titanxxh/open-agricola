export const ENCYCLOPEDIA_BROWSE_STORAGE_KEY = 'open-agricola:encyclopedia-browse'

export type EncyclopediaSessionResetOptions = {
  storage?: () => Pick<Storage, 'removeItem'> | null | undefined
  isReload?: () => boolean
}

const documentWasReloaded = (): boolean => {
  try {
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    return navigation?.type === 'reload'
  } catch {
    return false
  }
}

export function forgetEncyclopediaBrowseOnReload({
  storage = () => window.sessionStorage,
  isReload = documentWasReloaded,
}: EncyclopediaSessionResetOptions = {}): void {
  if (!isReload()) return
  try {
    storage()?.removeItem(ENCYCLOPEDIA_BROWSE_STORAGE_KEY)
  } catch {}
}
