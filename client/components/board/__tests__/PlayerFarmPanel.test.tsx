// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { installOfficialCardRegistry } from '../../../../shared/cards/__tests__/card-environment'
import { EngineStack } from '../../../../shared/engine'
import { registerLanguagePack } from '../../../../shared/i18n'
import { serializeState } from '../../../../shared/session/serialization'
import { createInitialState } from '../../../../shared/session/state-bootstrap'
import { rehydrateStateForClient, type ClientGameState } from '../../../services/rehydrate'
import guestIcon from '../../common/guest-icon.svg'
import { DesktopPublicFarms } from '../../../app/DesktopPublicFarms'
import { PlayerFarmPanel, type PlayerFarmPanelProps } from '../PlayerFarmPanel'

installOfficialCardRegistry()

function state(pending: number): ClientGameState {
  const game = createInitialState(73, { playerCount: 2 })
  game.currentPlayerIndex = 0
  const snapshot = serializeState(game, { engineStack: new EngineStack(), actionHooks: undefined })
  if (pending > 0) snapshot.players[0]!.playerPanelSummary.guests = { pending }
  return rehydrateStateForClient(snapshot)
}

const view: PlayerFarmPanelProps['view'] = {
  locale: 'en',
  visiblePlayerIds: ['p1'],
  devMode: false,
  currentStartPlayerId: '',
  nextStartPlayerId: '',
  playedCards: [],
  farmCells: [],
  roomPositions: new Set(),
  fieldPositions: new Set(),
  fieldMap: new Map(),
  stablePositions: new Set(),
  pendingRoomSet: new Set(),
  pendingStableSet: new Set(),
  roomSelectableSet: new Set(),
  stableSelectableSet: new Set(),
  specialStableSelectableSet: new Set(),
  pendingSpecialStableKey: null,
  builtSpecialStableKeys: new Set(),
  maxStableSelections: 0,
  plowSelectableSet: new Set(),
  pendingPlowTile: null,
  positionSelectableSet: new Set(),
  pendingPositionSelections: new Set(),
  pendingSowSelections: {},
  sowRemaining: { grain: 0, vegetable: 0, wood: 0, stone: 0, reed: 0 },
  sowSelectableMap: new Map(),
  extraSowTargets: [],
  pastureTiles: new Map(),
  pastureDisplayMap: new Map(),
  pastureCapacityMap: new Map(),
  houseDisplayMap: new Map(),
  stableDisplayMap: new Map(),
  isReorgActive: false,
  reorgRemaining: null,
  hasReorgOverflow: false,
  animalReorg: null,
  pendingFenceSet: new Set(),
  existingFenceSet: new Set(),
  fenceSelectableSet: new Set(),
  isSelectingMinor: false,
  isSelectingOccupation: false,
  isSelectingImprovementAny: false,
  selectableMinorIds: new Set(),
  selectableOccupationIds: new Set(),
  cardAvailability: {},
  futureCardResources: {},
  isInteractive: true,
}

const actions: PlayerFarmPanelProps['actions'] = {
  togglePositionSelection: () => {},
  toggleRoomTile: () => {},
  toggleStableTile: () => {},
  toggleSpecialStable: () => {},
  togglePlowTile: () => {},
  updateSowSelection: () => {},
  toggleFenceEdge: () => {},
  adjustReorgAnimal: () => {},
  confirmAnimalReorg: () => {},
  cancelAnimalDiscardPrompt: () => {},
  setViewPlayerId: () => {},
  resolveChoice: () => {},
}

const panel = (game: ClientGameState, viewedPlayerId: string, locale = view.locale) =>
  <PlayerFarmPanel state={game} viewedPlayerId={viewedPlayerId} view={{ ...view, locale }} actions={actions} />
const familyItem = (container: HTMLElement) => container.querySelector('.res-icon-child')!.closest('.res-compact-item')!
const guestItem = (container: HTMLElement) => container.querySelector('[data-testid="player-pending-guests"]')

describe('PlayerFarmPanel pending Guests', () => {
  it('shows the Guests the viewed player can still dispatch this round right after the family members', () => {
    const locale = 'en-x-guest-test'
    registerLanguagePack({ version: 1, locale, messages: { 'ui.guest.pending': 'Guests available ({count})' } })
    const { container } = render(panel(state(2), 'p1', locale))

    const guests = screen.getByRole('img', { name: 'Guests available (2)' })
    expect(guests).toHaveAttribute('title', 'Guests available (2)')
    expect(guests).toHaveTextContent(/^2$/)
    expect(guests?.querySelector('img')).toHaveAttribute('src', guestIcon)
    expect(familyItem(container)).toHaveTextContent('2/5')
    expect(guests?.previousElementSibling).toBe(familyItem(container))
  })

  it('shows the count of the player whose farm is viewed, not of the player to move', () => {
    const game = state(1)

    const { container, rerender } = render(panel(game, 'p2'))
    expect(guestItem(container)).toBeNull()
    rerender(panel(game, 'p1'))
    expect(guestItem(container)).toHaveTextContent(/^1$/)
  })

  it('drops the count once the Guest is dispatched or void, leaving the family members as they were', () => {
    const { container, rerender } = render(panel(state(1), 'p1'))
    expect(guestItem(container)).toHaveTextContent(/^1$/)

    rerender(panel(state(0), 'p1'))

    expect(guestItem(container)).toBeNull()
    expect(familyItem(container)).toHaveTextContent('2/5')
  })
})

describe('PlayerFarmPanel available workers', () => {
  it('shows the people the viewed player can still place, next to the family members', () => {
    const game = state(0)
    game.players[0]!.playerPanelSummary.workers = { available: 1 }
    const { container, rerender } = render(panel(game, 'p1'))
    const workers = () => container.querySelector('[data-testid="player-available-workers"]')

    expect(workers()?.querySelectorAll('.worker-icon')).toHaveLength(1)
    expect(workers()?.nextElementSibling).toBe(familyItem(container))
    expect(familyItem(container)).toHaveTextContent('2/5')

    rerender(panel(game, 'p2'))
    expect(workers()?.querySelectorAll('.worker-icon')).toHaveLength(2)
  })

  it('leaves the count out for snapshots recorded without it', () => {
    const game = state(0)
    delete game.players[0]!.playerPanelSummary.workers
    const { container } = render(panel(game, 'p1'))

    expect(container.querySelector('[data-testid="player-available-workers"]')).toBeNull()
    expect(familyItem(container)).toHaveTextContent('2/5')
  })
})

describe('PlayerFarmPanel harvest needs', () => {
  it('shows the food need in the food amount and highlights a shortage only in the harvest round', () => {
    const game = state(0)
    const player = game.players[0]!
    player.resources.food = 1
    player.harvestRequirements = { round: 4, food: 4, fuel: null }
    game.round = 3
    const { container, rerender } = render(panel(game, 'p1'))
    const food = () => container.querySelector('.player-resources-compact .res-icon-food')!.closest('.res-compact-item')!

    expect(food()).toHaveTextContent(/^1\/4$/)
    expect(food().querySelector('.harvest-need--short')).toBeNull()

    rerender(panel({ ...game, round: 4 }, 'p1'))
    expect(food().querySelector('.harvest-need--short')).toHaveTextContent('1/4')
    expect(food()).toHaveAttribute('title', 'Food: 1 · Feeding requires 4 food · Harvest this round')

    rerender(panel({ ...game, players: [{ ...player, harvestRequirements: null }, game.players[1]!] }, 'p1'))
    expect(food()).toHaveTextContent(/^1$/)
  })
})

describe('DesktopPublicFarms', () => {
  it('updates turn markers and navigation while keeping hands and selection controls private', () => {
    const game = state(0)
    const first = vi.fn()
    const second = vi.fn()
    const farms = (setViewPlayerId: (id: string) => void, turnPlayerId = 'p1', viewedPlayerId = 'p1') => (
      <DesktopPublicFarms state={game} viewedPlayerId={viewedPlayerId} pastureCapacities={{}}
        view={{ ...view, turnPlayerId }} actions={{ setViewPlayerId }} />
    )
    const { container, rerender } = render(farms(first))
    const tabs = () => container.querySelectorAll('.player-tab')
    expect(tabs()[0]).toHaveAttribute('aria-current', 'true')
    rerender(farms(second))
    fireEvent.click(tabs()[1]!)
    expect(second).toHaveBeenCalledWith('p2')
    expect(first).not.toHaveBeenCalled()
    rerender(farms(second, 'p2'))
    expect(tabs()[1]).toHaveAttribute('aria-current', 'true')
    expect(tabs()[0]).not.toHaveAttribute('aria-current')
    rerender(farms(second, 'p2', 'p2'))
    expect(container.querySelector('.desktop-public-farm')).toHaveAttribute('data-player-id', 'p1')
    expect(container.querySelector('.hand-section')).toBeNull()
    expect(container.querySelector('.farm-fence-hit')).toBeNull()
  })

  it('updates borrowed displays, future resources, infirmary and capacities independently of the viewed farm', () => {
    const game = state(0)
    const owner = game.players[0]!
    const player = game.players[1]!
    owner.name = 'Owner'
    owner.nameIsDefault = false
    player.playedCardChronology = ['minor:A001_Shelter']
    player.borrowedPlayedCardAnimalZones = [{
      id: 'shared', cardId: 'M033_NightPasture', zoneType: 'card', displaySource: 'borrowed-played-card',
      ownerPlayerId: 'p1', animalOwnerPlayerId: 'p2', animalType: 'sheep', animalCount: 1, capacity: 2,
    }]
    player.pastures = [{ id: 'pasture', animalType: 'sheep', animalCount: 1, tiles: [{ row: 1, col: 3 }], size: 1, stables: 0 }]
    const farms = (snapshot: ClientGameState, capacity = 2, futureCardResources = view.futureCardResources) =>
      <DesktopPublicFarms state={snapshot} viewedPlayerId="p1" pastureCapacities={{ p2: { pasture: capacity } }}
        view={{ ...view, futureCardResources }} actions={actions} />
    const { container, rerender } = render(farms(game))
    const pasture = () => container.querySelector('.farm-cell .pasture-count')
    expect(container.querySelector('.borrowed-played-card-owner')).toHaveTextContent('Owner')
    expect(pasture()).toHaveTextContent('/2')
    rerender(farms(game, 4))
    expect(pasture()).toHaveTextContent('/4')
    const resources = { A001_Shelter: [{ playerId: 'p1', name: 'Owner', color: owner.color, resources: { wood: 1 } }] }
    rerender(farms(game, 4, resources))
    expect(container.querySelector('.card-future-item')).toHaveAttribute('title', expect.stringContaining('Owner'))
    const renamed = { ...game, players: [{ ...owner, name: 'Neighbor' }, player] }
    rerender(farms(renamed, 4, resources))
    expect(container.querySelector('.borrowed-played-card-owner')).toHaveTextContent('Neighbor')
    const infirmary = { ...game.actionSpaces[0]!, id: 'moor-infirmary', takenBy: [{ playerId: 'p2', workerId: 'worker' }] }
    rerender(farms({ ...renamed, enableFarmersOfTheMoor: true, actionSpaces: [infirmary] }, 4, resources))
    expect(container.querySelector('.res-icon-infirmary-worker')?.parentElement).toHaveTextContent('1')
  })
})
