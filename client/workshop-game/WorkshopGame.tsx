import { useSyncExternalStore } from 'react'
import { GameContainerApi } from '../app/GameContainerApi'
import { getGameLoadProgress } from '../app/game-load-progress'
import { GameLoadScreen } from '../components/common/GameLoadScreen'
import { useAuth } from '../contexts/AuthContext'
import { useLocale } from '../contexts/LocaleContext'
import { getBrowserReloadRequired, subscribeBrowserReload } from '../services/browser-api'

export function StandaloneLink() {
  return <a href={import.meta.env.BASE_URL} target="_blank" rel="noopener noreferrer">Open Agricola</a>
}

export function WorkshopGame() {
  const { loading, user } = useAuth()
  const { t } = useLocale()
  const reloadRequired = useSyncExternalStore(subscribeBrowserReload, getBrowserReloadRequired)
  if (reloadRequired) return <StandaloneLink />
  if (loading) {
    const { percent, labelKey } = getGameLoadProgress('auth')
    return <GameLoadScreen percent={percent} label={t(labelKey)} />
  }
  return user ? <GameContainerApi workshopSandbox /> : <StandaloneLink />
}
