import { PrereleaseBoundary } from '../app/PrereleaseBoundary'
import { isPrereleaseClient } from '../services/prerelease-runtime'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AppErrorBoundary } from '../app/AppErrorBoundary'
import { StandaloneLink, WorkshopGame } from './WorkshopGame'
import { installStaleChunkRecovery } from '../app/stale-chunk-recovery'
import { AuthProvider } from '../contexts/AuthProvider'
import { LocaleProvider } from '../contexts/LocaleProvider'
import { loadCardsManifest } from '../services/card-meta'
import { loadFullLanguage, loadLanguageManifest } from '../services/language-pack'
import '../index.css'
import '../App.css'
import '../styles/card-sprite.css'
import { readStoredLocale } from '../utils/locale-storage'

export async function initializeWorkshopGame(root: HTMLElement): Promise<void> {
  installStaleChunkRecovery()
  const manifest = await loadLanguageManifest()
  const saved = readStoredLocale()
  const locale = manifest.languages.find(language => language.id === saved)?.id ?? manifest.defaultLocale
  await Promise.all([loadFullLanguage(locale), isPrereleaseClient() ? undefined : loadCardsManifest()])
  createRoot(root).render(
    <StrictMode>
      <AppErrorBoundary fallback={<StandaloneLink />}>
        <LocaleProvider><PrereleaseBoundary><AuthProvider><WorkshopGame /></AuthProvider></PrereleaseBoundary></LocaleProvider>
      </AppErrorBoundary>
    </StrictMode>,
  )
}
