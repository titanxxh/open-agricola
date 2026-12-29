import { infirmaryWorkerCount } from '../../app/farm-board-projection'
import type { ClientGameState } from '../../services/rehydrate'
import type { ReactNode } from 'react'
import { isBeforeHarvestFeeding } from './harvest-need'
import {
  FarmBoard,
  type FarmBoardActions,
  type FarmBoardView,
} from './FarmBoard'

export interface PlayerFarmPanelProps {
  state: ClientGameState
  viewedPlayerId: string
  view: Omit<
    FarmBoardView,
    'players' | 'currentPlayer' | 'displayPlayer' | 'infirmaryWorkerCount' | 'playerPanelSummary' | 'harvest'
  >
  actions: FarmBoardActions
  inlineCardStats?: boolean
  handOutlet?: HTMLElement | null
  improvementSupply?: ReactNode
  showHand?: boolean
}

export function PlayerFarmPanel({ state, viewedPlayerId, ...props }: PlayerFarmPanelProps) {
  const currentPlayer = state.players[state.currentPlayerIndex]
  const displayPlayer = state.players.find((p) => p.id === viewedPlayerId) ?? currentPlayer
  if (!currentPlayer || !displayPlayer) return null
  return (
    <FarmPanel
      {...props}
      players={state.players}
      currentPlayer={currentPlayer}
      displayPlayer={displayPlayer}
      round={state.round}
      beforeFeeding={isBeforeHarvestFeeding(state)}
      infirmaryWorkerCount={infirmaryWorkerCount(state, displayPlayer.id)}
    />
  )
}

type FarmPanelProps = Omit<PlayerFarmPanelProps, 'state' | 'viewedPlayerId'> &
  Pick<FarmBoardView, 'players' | 'currentPlayer' | 'infirmaryWorkerCount'> & {
    displayPlayer: ClientGameState['players'][number]
    round: number
    beforeFeeding: boolean
  }

export function FarmPanel({
  players, currentPlayer, displayPlayer, round, beforeFeeding, infirmaryWorkerCount, view, ...props
}: FarmPanelProps) {
  return (
    <div className="player-farm-panel">
      <FarmBoard
        {...props}
        view={{
          ...view,
          players,
          currentPlayer,
          displayPlayer,
          infirmaryWorkerCount,
          playerPanelSummary: displayPlayer.playerPanelSummary,
          harvest: { currentRound: round, beforeFeeding, requirements: displayPlayer.harvestRequirements },
        }}
      />
    </div>
  )
}
