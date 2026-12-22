import { useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useLocale } from '../contexts/LocaleContext'
import { BrandMark } from '../components/common/BrandMark'
import { CLASSIC_EDITION_ENABLED } from '../../shared/contract/card-edition'
import { prefetchLocalSandboxEngine } from '../local-sandbox/opaque-worker'
import { buildLocalGameConfig, parseLocalSandboxStatus, stashLocalSandboxConfig } from '../local-sandbox/workshop-launch'
import { prereleaseStorageKey } from '../services/prerelease-runtime'
import { randomUuid } from '../utils/uuid'
import { workshopGameUrl } from '../workshop-game/bootstrap'
import { CardEditionSetup } from './CardEditionSetup'
import { classicDeckPoolNotice, toggleClassicDeck, useClassicDeckPool } from './classic-card-setup'
import { DEFAULT_SANDBOX_SETTINGS, SANDBOX_PLAYER_COUNTS, normalizeSandboxSettings, type SandboxSettings } from './workshop/workshop-page-model'
import '../styles/pages/workshop.css'

const SETTINGS_KEY = 'open-agricola-prerelease-sandbox-settings'

function readStoredSettings(): SandboxSettings {
  try {
    return normalizeSandboxSettings(JSON.parse(window.localStorage.getItem(prereleaseStorageKey(SETTINGS_KEY)) ?? 'null'))
  } catch {
    return normalizeSandboxSettings(null)
  }
}

export function PrereleaseSandboxPage() {
  const { user } = useAuth(), { t } = useLocale()
  const [settings, setSettings] = useState(readStoredSettings)
  const [game, setGame] = useState<{ key: number; fresh: boolean } | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const frame = useRef<HTMLIFrameElement>(null), launch = useRef('')
  const incompatibleId = useId()
  const isClassic = CLASSIC_EDITION_ENABLED && settings.card_edition === 'classic'
  const classicPool = useClassicDeckPool(isClassic, { playerCount: settings.player_count }, settings.classic_deck_ids)
  const notice = isClassic ? classicDeckPoolNotice(t, classicPool) : null

  useEffect(() => { prefetchLocalSandboxEngine() }, [])
  useEffect(() => {
    try {
      window.localStorage.setItem(prereleaseStorageKey(SETTINGS_KEY), JSON.stringify(settings))
    } catch {
      return
    }
  }, [settings])
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || !frame.current || event.source !== frame.current.contentWindow) return
      const status = parseLocalSandboxStatus(event.data)
      if (!status || status.launchId !== launch.current) return
      setErrors(status.kind === 'failed' ? [status.error] : status.cardWarnings)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [])

  const update = (patch: Partial<SandboxSettings>) => setSettings(current => normalizeSandboxSettings({ ...current, ...patch }))
  const toggleDeck = (deck: string) => update({
    deck_ids: settings.deck_ids.includes(deck) ? settings.deck_ids.filter(entry => entry !== deck) : [...settings.deck_ids, deck],
  })

  const start = () => {
    if (notice) return
    const launchId = randomUuid()
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]! % 2_147_483_647
    const effective: SandboxSettings = isClassic
      ? { ...settings, card_edition: 'classic', classic_deck_ids: classicPool.selectedDeckIds,
        enable_through_the_seasons: false, enable_farmers_of_the_moor: false, allow_incomplete_farmers_of_the_moor_minor_deal: false }
      : { ...settings, card_edition: undefined, classic_deck_ids: undefined }
    try {
      stashLocalSandboxConfig(buildLocalGameConfig([], effective, { instanceId: launchId, seed }), user?.id ?? 'anon')
    } catch (reason) {
      setErrors([`${t('platform.sandboxNetworkError')}${reason instanceof Error && reason.message ? `: ${reason.message}` : ''}`])
      return
    }
    launch.current = launchId
    setErrors([])
    setGame(current => ({ key: (current?.key ?? 0) + 1, fresh: current !== null }))
  }

  return (
    <main className="ws-page prerelease-workshop-page" data-testid="prerelease-sandbox">
      <header className="prerelease-workshop-panel">
        <BrandMark title="Open Agricola" homeLinkLabel={t('platform.backToLobbyPlain')} />
        <h1>{t('platform.sandbox')}</h1>
      </header>
      <section className="prerelease-workshop-panel ws-sandbox-config-panel" aria-label={t('platform.sandbox')}>
        <fieldset className="ws-sandbox-config-group prerelease-sandbox-fieldset">
          <legend className="ws-sandbox-config-label">{t('platform.sandboxPlayerCount')}</legend>
          <div className="prerelease-sandbox-options">
            {SANDBOX_PLAYER_COUNTS.map(count => (
              <label key={count} className="ws-sandbox-toggle">
                <input type="radio" name="prerelease-sandbox-player-count" checked={settings.player_count === count}
                  onChange={() => update({ player_count: count })} />
                <span>{t('platform.sandboxPlayerCountOption', { count })}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {CLASSIC_EDITION_ENABLED && (
          <CardEditionSetup
            edition={isClassic ? 'classic' : 'revised'}
            onEditionChange={edition => update({ card_edition: edition === 'classic' ? 'classic' : undefined })}
            pool={classicPool}
            onDeckToggle={deck => {
              if (classicPool.status === 'ready') update({ classic_deck_ids: toggleClassicDeck(settings.classic_deck_ids ?? classicPool.defaultDeckIds, deck) })
            }}
            incompatibleDescriptionId={incompatibleId}
          />
        )}
        {!isClassic && (
          <fieldset className="ws-sandbox-config-group prerelease-sandbox-fieldset">
            <legend className="ws-sandbox-config-label">{t('platform.sandboxDecks')}</legend>
            <div className="prerelease-sandbox-options">
              {DEFAULT_SANDBOX_SETTINGS.deck_ids.map(deck => (
                <label key={deck} className="ws-sandbox-toggle">
                  <input type="checkbox" checked={settings.deck_ids.includes(deck)}
                    disabled={settings.deck_ids.length === 1 && settings.deck_ids.includes(deck)} onChange={() => toggleDeck(deck)} />
                  <span>{deck}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset className="ws-sandbox-config-group prerelease-sandbox-fieldset">
          <legend className="ws-sandbox-config-label">{t('platform.sandboxVariants')}</legend>
          <div className="ws-sandbox-toggle-column">
            <label className="ws-sandbox-toggle">
              <input type="checkbox" checked={!isClassic && settings.enable_through_the_seasons} disabled={isClassic}
                aria-describedby={isClassic ? incompatibleId : undefined}
                onChange={event => update({ enable_through_the_seasons: event.target.checked })} />
              <span>{t('platform.sandboxVariantThroughTheSeasons')}</span>
            </label>
            <label className="ws-sandbox-toggle">
              <input type="checkbox" checked={!isClassic && settings.enable_farmers_of_the_moor} disabled={isClassic}
                aria-describedby={isClassic ? incompatibleId : undefined}
                onChange={event => update({ enable_farmers_of_the_moor: event.target.checked })} />
              <span>{t('platform.sandboxVariantFarmersOfTheMoor')}</span>
            </label>
            {!isClassic && settings.enable_farmers_of_the_moor && (
              <label className="ws-sandbox-toggle">
                <input type="checkbox" checked={settings.allow_incomplete_farmers_of_the_moor_minor_deal}
                  onChange={event => update({ allow_incomplete_farmers_of_the_moor_minor_deal: event.target.checked })} />
                <span>{t('platform.sandboxAllowIncompleteFarmersOfTheMoorMinorDeal')}</span>
              </label>
            )}
            <label className="ws-sandbox-toggle">
              <input type="checkbox" checked={settings.enable_snake_opening}
                onChange={event => update({ enable_snake_opening: event.target.checked })} />
              <span>{t('platform.sandboxVariantSnakeOpening')}</span>
            </label>
          </div>
        </fieldset>
      </section>
      {notice && <p role="status" className="card-edition-notice">{notice}</p>}
      {errors.length > 0 && <div role="alert">{errors.map(error => <p key={error}>{error}</p>)}</div>}
      <div className="sandbox-embed">
        <div className="sandbox-embed-toolbar">
          <button type="button" className="btn-primary ws-btn-sm" disabled={notice !== null} onClick={start}>
            {t(game ? 'platform.restartSandbox' : 'platform.startSandbox')}
          </button>
          {game && (
            <button type="button" className="btn-secondary ws-btn-sm" onClick={() => { launch.current = ''; setGame(null) }}>
              {t('platform.closeSandbox')}
            </button>
          )}
        </div>
        {game && <iframe key={game.key} ref={frame} className="sandbox-embed-frame" src={workshopGameUrl(game.fresh)} title={t('platform.sandbox')} />}
      </div>
    </main>
  )
}
