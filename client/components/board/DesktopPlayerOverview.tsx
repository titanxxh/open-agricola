import { t, type Locale } from '../../../shared/i18n'
import type { ClientGameState } from '../../services/rehydrate'
import { formatScore } from '../../utils/format-score'
import type { PlayerScoreSummary } from '../../../shared/domain'
import { GuestIcon } from '../common/GuestIcon'
import { WorkerIcons } from '../common/WorkerIcons'
import { HarvestNeedAmount } from './HarvestNeedAmount'
import { harvestNeedLabel } from './harvest-need'

const resources = ['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable', 'fruit', 'cider', 'food', 'sheep', 'boar', 'cattle', 'begging', 'fuel', 'horse'] as const

type Props = {
  locale: Locale
  currentRound: number
  beforeFeeding: boolean
  players: ClientGameState['players']
  playerNames: Record<string, string>
  scores: readonly Pick<PlayerScoreSummary, 'playerId' | 'total'>[]
  viewedPlayerId: string
  currentPlayerId: string
  onViewPlayer: (playerId: string) => void
}

export function DesktopPlayerOverview({ locale, currentRound, beforeFeeding, players, playerNames, scores, viewedPlayerId, currentPlayerId, onViewPlayer }: Props) {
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
            {resources.filter(resource => player.resources[resource] !== undefined).map(resource => {
              const held = player.resources[resource] ?? 0
              if (resource === 'food' || resource === 'fuel') {
                const needs = { currentRound, beforeFeeding, requirements: player.harvestRequirements }
                return (
                  <span key={resource} role="img" className="desktop-player-overview__harvest-need" title={harvestNeedLabel(locale, resource, held, needs)}>
                    <span className={`res-icon res-icon-${resource}`} aria-hidden="true" />
                    <HarvestNeedAmount resource={resource} held={held} needs={needs} />
                  </span>
                )
              }
              return (
                <span key={resource} title={`${t(locale, `resources.${resource}`)}: ${held}`}>
                  <span className={`res-icon res-icon-${resource}`} aria-hidden="true" />
                  <span>{held}</span>
                </span>
              )
            })}
            {player.playerPanelSummary.workers ? (
              <span
                role="img"
                className="desktop-player-overview__workers"
                title={`${t(locale, 'ui.workers')}: ${player.playerPanelSummary.workers.available}`}
                data-testid="player-available-workers"
              >
                <WorkerIcons color={player.color} count={player.playerPanelSummary.workers.available} />
              </span>
            ) : null}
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
        </section>
      ))}
    </div>
  )
}
