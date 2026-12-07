import { t as translateMessage, type Locale } from '../../../shared/i18n'
import { useSyncExternalStore, type CSSProperties } from 'react'
import { SelectButton } from '../common/SelectButton'
import { formatScore } from '../../utils/format-score'

export interface PlayerSummary {
  id: string
  name: string
  score?: number
  color?: string
  isYou?: boolean
  isCurrent?: boolean
  isOperating?: boolean
}

interface Props {
  locale: Locale
  players: PlayerSummary[]
  active: string
  onChange: (id: string) => void
}

const MOBILE_QUERY = '(max-width: 900px)'

const canMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'

const subscribeMobile = (onChange: () => void) => {
  if (!canMatchMedia()) return () => {}
  const mq = window.matchMedia(MOBILE_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const readMobile = () => canMatchMedia() && window.matchMedia(MOBILE_QUERY).matches

const readServerMobile = () => false

export function PlayerTabs({ locale, players, active, onChange }: Props) {
  const isMobile = useSyncExternalStore(subscribeMobile, readMobile, readServerMobile)

  if (isMobile) {
    return (
      <SelectButton
        ariaLabel={translateMessage(locale, "ui.copy.client_components_board_PlayerTabs_tsx.switch_player_view_c4f461")}
        className="player-tabs__select"
        value={active}
        onChange={onChange}
        options={players.map((p) => ({
          value: p.id,
          label: `${p.isYou ? '☆ ' : ''}${p.name}${p.isCurrent ? ` · ${translateMessage(locale, 'ui.currentPlayer')}` : ''} · ${formatScore(p.score ?? 0)}`,
        }))}
      />
    )
  }

  return (
    <div role="tablist" className={`player-tabs${players.length >= 6 ? ' player-tabs--many' : ''}`}>
      {players.map((p) => (
        <button
          key={p.id}
          type="button"
          role="tab"
          data-player={p.id}
          data-owned={p.isYou}
          data-operating={p.isOperating}
          aria-selected={p.id === active}
          aria-current={p.isCurrent ? 'true' : undefined}
          className={[
            'player-tabs__tab',
            p.id === active && 'is-active',
            p.isCurrent && 'is-current-turn',
            p.isYou && 'is-you',
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={() => onChange(p.id)}
          style={p.color ? ({ '--player-color': p.color } as CSSProperties) : undefined}
        >
          <span className="player-tabs__avatar" aria-hidden>
            {p.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="player-tabs__name" title={p.name}>
            {p.isYou && <span aria-label="you">☆</span>} {p.name}
          </span>
          {p.isCurrent ? <span className="turn-marker" aria-label={translateMessage(locale, 'ui.currentPlayer')}>◀</span> : null}
          {p.score !== undefined && <span className="player-tabs__score">{formatScore(p.score)}</span>}
        </button>
      ))}
    </div>
  )
}
