import { t, type Locale } from '../../../shared/i18n'
import type { ClientGameState } from '../../services/rehydrate'
import { formatScore } from '../../utils/format-score'
import type { PlayerScoreSummary } from '../../../shared/domain'
import { GuestIcon } from '../common/GuestIcon'
import { HarvestRequirements } from './HarvestRequirements'

const resources = ['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable', 'food', 'sheep', 'boar', 'cattle', 'begging', 'fuel', 'horse'] as const

type Props = {
  locale: Locale
  currentRound: number
  players: ClientGameState['players']
  playerNames: Record<string, string>
  scores: readonly Pick<PlayerScoreSummary, 'playerId' | 'total'>[]
  viewedPlayerId: string
  currentPlayerId: string
  onViewPlayer: (playerId: string) => void
}

export function DesktopPlayerOverview({ locale, currentRound, players, playerNames, scores, viewedPlayerId, currentPlayerId, onViewPlayer }: Props) {
  return (
    <div className="desktop-player-overview">
      {players.map(player => (
        <section key={player.id} className={`desktop-player-overview__player${player.id === currentPlayerId ? ' is-current-turn' : ''}`} data-player-color={player.color}>
          <button type="button" className="desktop-player-overview__name" aria-pressed={player.id === viewedPlayerId} aria-current={player.id === currentPlayerId ? 'true' : undefined} onClick={() => onViewPlayer(player.id)}>
            <span>{playerNames[player.id]}</span>
            {player.id === currentPlayerId ? <span className="desktop-player-overview__turn turn-marker" aria-label={t(locale, 'ui.currentPlayer')}>◀</span> : null}
            <span className="desktop-player-overview__score">{formatScore(scores.find(summary => summary.playerId === player.id)?.total ?? 0)}</span>
          </button>
          <div className="desktop-player-overview__resources">
            {resources.filter(resource => player.resources[resource] !== undefined).map(resource => (
              <span key={resource} title={`${t(locale, `resources.${resource}`)}: ${player.resources[resource]}`}>
                <span className={`res-icon res-icon-${resource}`} aria-hidden="true" />
                <span>{player.resources[resource]}</span>
              </span>
            ))}
            <span className="desktop-player-overview__family" title={t(locale, 'ui.family')}><span className="res-icon res-icon-child" aria-hidden="true" /><span>{player.playerPanelSummary.family.used}/{player.playerPanelSummary.family.limit}</span></span>
            {player.playerPanelSummary.guests?.pending ? (
              <span
                role="img"
                title={t(locale, 'ui.guest.pending', { count: player.playerPanelSummary.guests.pending })}
                data-testid="player-pending-guests"
              >
                <GuestIcon /><span>{player.playerPanelSummary.guests.pending}</span>
              </span>
            ) : null}
          </div>
          <HarvestRequirements locale={locale} currentRound={currentRound} requirements={player.harvestRequirements} />
        </section>
      ))}
    </div>
  )
}
