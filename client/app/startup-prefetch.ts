import type { PlatformPage } from '../utils/platform-page-url'

export type StartupLoaders = {
  cardText: () => Promise<unknown>
  cardsManifest: () => Promise<unknown>
  screen: Partial<Record<PlatformPage, () => Promise<unknown>>>
}

const CARD_PAGES: ReadonlySet<PlatformPage> = new Set(['game', 'workshop', 'encyclopedia'])

export const showsCards = (page: PlatformPage): boolean => CARD_PAGES.has(page)

export function prefetchCardScreen(page: PlatformPage, loaders: StartupLoaders): void {
  const quiet = (load: (() => Promise<unknown>) | undefined) => { void load?.().catch(() => {}) }
  quiet(loaders.cardText)
  quiet(loaders.cardsManifest)
  quiet(loaders.screen[page])
}

export function afterFirstRender(task: () => void, win: Pick<Window, 'setTimeout'> & Partial<Pick<Window, 'requestIdleCallback' | 'requestAnimationFrame'>> = window): void {
  const idle = () => {
    if (win.requestIdleCallback) win.requestIdleCallback(() => task(), { timeout: 2000 })
    else win.setTimeout(task, 200)
  }
  if (win.requestAnimationFrame) win.requestAnimationFrame(() => { win.setTimeout(idle, 0) })
  else win.setTimeout(idle, 0)
}
