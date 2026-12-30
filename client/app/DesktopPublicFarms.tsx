import { memo } from 'react'
import { t } from '../../shared/i18n'
import { positionKey } from '../../shared/domain/farm'
import type { ClientGameState } from '../services/rehydrate'
import { boardContent, sameBoardInput } from '../components/board/board-render-input'
import { isBeforeHarvestFeeding } from '../components/board/harvest-need'
import { FarmPanel } from '../components/board/PlayerFarmPanel'
import type { FarmBoardActions, FarmBoardView } from '../components/board/FarmBoard'
import { buildFarmBoardProjection, infirmaryWorkerCount } from './farm-board-projection'
import { buildBorrowedPlayedCardDisplays } from './hooks/use-animal-reorg-flow'
import { NO_SOW_REMAINING } from './farm-selection-draft-presentation'

type PublicView = Pick<FarmBoardView,
  'locale' | 'turnPlayerId' | 'currentStartPlayerId' | 'nextStartPlayerId' | 'futureCardResources'
>

type Props = {
  state: ClientGameState
  viewedPlayerId: string
  pastureCapacities: Record<string, Record<string, number>>
  view: PublicView
  actions: Pick<FarmBoardActions, 'setViewPlayerId'>
}

type PublicFarmProps = Pick<FarmBoardView, 'players' | 'currentPlayer' | 'infirmaryWorkerCount' | 'borrowedPlayedCardDisplays'> & {
  content: ReturnType<typeof boardContent>
  player: ClientGameState['players'][number]
  round: number
  beforeFeeding: boolean
  capacities?: Record<string, number>
  view: PublicView
  actions: Props['actions']
}

const disabled = () => {}
const readOnlyActions = {
  togglePositionSelection: disabled,
  toggleRoomTile: disabled,
  toggleStableTile: disabled,
  toggleSpecialStable: disabled,
  togglePlowTile: disabled,
  updateSowSelection: disabled,
  toggleFenceEdge: disabled,
  toggleCanalEdge: disabled,
  adjustReorgAnimal: disabled,
  confirmAnimalReorg: disabled,
  cancelAnimalDiscardPrompt: disabled,
  resolveChoice: disabled,
}

const PublicFarm = memo(function PublicFarm({
  player, players, currentPlayer, round, beforeFeeding, infirmaryWorkerCount, borrowedPlayedCardDisplays, capacities, view, actions,
}: PublicFarmProps) {
  const farm = buildFarmBoardProjection({
    displayPlayer: player,
    interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
    selectionInteraction: null,
    pastureCapacities: { [player.id]: capacities ?? {} },
  })
  return (
    <div className="desktop-public-farm" data-player-id={player.id}>
      <FarmPanel
        players={players}
        currentPlayer={currentPlayer}
        displayPlayer={player}
        round={round}
        beforeFeeding={beforeFeeding}
        infirmaryWorkerCount={infirmaryWorkerCount}
        showHand={false}
        view={{
          ...view,
          ...farm,
          borrowedPlayedCardDisplays,
          visiblePlayerIds: [],
          fieldPositions: new Set(player.fields.map(positionKey)),
          maxStableSelections: 0,
          plowSelectableSet: new Set(),
          pendingPlowTile: null,
          pendingPositionSelections: new Set(),
          pendingSowSelections: {},
          sowRemaining: NO_SOW_REMAINING,
          pendingFenceSet: new Set(),
          isReorgActive: false,
          hasReorgOverflow: false,
          animalReorg: null,
          isSelectingMinor: false,
          isSelectingOccupation: false,
          isSelectingImprovementAny: false,
          selectableMinorIds: new Set(),
          selectableOccupationIds: new Set(),
          cardAvailability: {},
          devMode: false,
          isInteractive: false,
        }}
        actions={{ ...readOnlyActions, ...actions }}
      />
    </div>
  )
}, sameBoardInput)

export function DesktopPublicFarms({ state, viewedPlayerId, pastureCapacities, view, actions }: Props) {
  const players = state.players.map(({ id, name, nameIsDefault, color }) => ({ id, name, nameIsDefault, color }))
  const currentPlayer = players[state.currentPlayerIndex]
  const { locale, turnPlayerId, currentStartPlayerId, nextStartPlayerId, futureCardResources } = view
  const publicView = { locale, turnPlayerId, currentStartPlayerId, nextStartPlayerId, futureCardResources }
  const content = boardContent(locale)
  return (
    <section className="desktop-public-farms" data-section-target="public-farms">
      <h2>{t(locale, 'ui.publicFarms')}</h2>
      <div className="desktop-public-farms__grid">
        {currentPlayer && state.players.filter(player => player.id !== viewedPlayerId).map(player => (
          <PublicFarm
            key={player.id}
            content={content}
            player={player}
            players={players}
            currentPlayer={currentPlayer}
            round={state.round}
            beforeFeeding={isBeforeHarvestFeeding(state)}
            infirmaryWorkerCount={infirmaryWorkerCount(state, player.id)}
            borrowedPlayedCardDisplays={buildBorrowedPlayedCardDisplays(state, player, null)}
            capacities={pastureCapacities[player.id]}
            view={publicView}
            actions={{ setViewPlayerId: actions.setViewPlayerId }}
          />
        ))}
      </div>
    </section>
  )
}
