// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'

import { getPlayerPanelSupplySummary } from '../../../../shared/domain/player-panel-summary'
import type { GameState, PlayerState, Resource } from '../../../../shared/contract/types'
import { FarmBoard, type FarmBoardProps } from '../FarmBoard'

afterEach(() => cleanup())

const resources = (): Resource => ({
  wood: 0,
  clay: 0,
  reed: 0,
  stone: 0,
  food: 0,
  grain: 0,
  vegetable: 0,
  sheep: 0,
  boar: 0,
  cattle: 0,
  begging: 0,
})

const createPlayer = (): PlayerState => ({
  id: 'p1',
  name: 'Player A',
  color: 'red',
  resources: resources(),
  workers: [
    { id: '1', isActive: true },
    { id: '2', isActive: true },
    { id: '3', isActive: false },
    { id: '4', isActive: false },
    { id: '5', isActive: false },
  ],
  rooms: 2,
  houseType: 'wood',
  fields: [],
  fences: 0,
  roomTiles: [],
  stableTiles: [],
  improvements: [],
  minorHand: [],
  minorPlayed: [],
  occupationHand: [],
  occupationPlayed: [],
  houseAnimals: {},
  stableAnimals: {},
  pastures: [],
  fenceSegments: [],
  majorEffects: { wellRounds: 0 },
  startPlayer: false,
  activeModifiers: [],
  cardStates: {},
})

const createProps = (
  player: PlayerState,
  viewOverrides: Partial<FarmBoardProps['view']> = {},
  actionOverrides: Partial<FarmBoardProps['actions']> = {},
): FarmBoardProps => ({
  view: {
    locale: 'en',
    players: [player],
    currentPlayer: player,
    displayPlayer: player,
    visiblePlayerIds: [player.id],
    playerPanelSummary: getPlayerPanelSupplySummary({ players: [player], actionSpaces: [] } as unknown as GameState, player),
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
    ...viewOverrides,
  },
  actions: {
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
    ...actionOverrides,
  },
})

describe('FarmBoard specialStable center overlay interaction', () => {
  it('toggles specialStable with the 2x2 top-left when the center overlay is clicked', () => {
    const player = createPlayer()
    const toggleSpecialStable = vi.fn()
    const { container } = render(
      <FarmBoard
        {...createProps(player, {
          farmCells: [
            { key: 'tile-1-1', type: 'tile', tileRow: 1, tileCol: 1 },
            { key: '4-6', type: 'post' },
          ],
          specialStableSelectableSet: new Set(['1-2']),
        }, {
          toggleSpecialStable,
        })}
      />,
    )

    const overlay = container.querySelector('[data-special-stable-center-key="1-2"]')
    expect(overlay).not.toBeNull()
    expect(overlay?.querySelector('.res-icon-barn')).toBeNull()
    fireEvent.click(overlay!)
    expect(toggleSpecialStable).toHaveBeenCalledTimes(1)
    expect(toggleSpecialStable).toHaveBeenCalledWith({ row: 1, col: 2 })
  })

  it('does not toggle specialStable when the 2x2 top-left tile is clicked', () => {
    const player = createPlayer()
    const toggleSpecialStable = vi.fn()
    const { container } = render(
      <FarmBoard
        {...createProps(player, {
          farmCells: [
            { key: 'tile-1-1', type: 'tile', tileRow: 1, tileCol: 1 },
            { key: '4-4', type: 'post' },
          ],
          specialStableSelectableSet: new Set(['1-1']),
        }, {
          toggleSpecialStable,
        })}
      />,
    )

    const tile = container.querySelector('[data-farm-tile-key="1-1"]')
    expect(tile).not.toBeNull()
    fireEvent.click(tile!)
    expect(toggleSpecialStable).not.toHaveBeenCalled()
  })

  it('renders one independent center overlay per candidate', () => {
    const player = createPlayer()
    const { container } = render(
      <FarmBoard
        {...createProps(player, {
          farmCells: [
            { key: '2-2', type: 'post' },
            { key: '4-6', type: 'post' },
          ],
          specialStableSelectableSet: new Set(['0-0', '1-2']),
        })}
      />,
    )

    expect(
      container.querySelectorAll('.special-stable-center-overlay').length,
    ).toBe(2)
    expect(
      container.querySelector('[data-special-stable-center-key="0-0"]'),
    ).not.toBeNull()
    expect(
      container.querySelector('[data-special-stable-center-key="1-2"]'),
    ).not.toBeNull()
  })

})

describe('FarmBoard built special-stable center overlay', () => {
  it('renders a solid built overlay at the 2x2 center for a built special stable', () => {
    const player = { ...createPlayer(), color: 'green' as const }
    const { container } = render(
      <FarmBoard
        {...createProps(player, {
          players: [player],
          currentPlayer: player,
          displayPlayer: player,
          farmCells: [{ key: '2-2', type: 'post' }],
          builtSpecialStableKeys: new Set(['0-0']),
        })}
      />,
    )

    const overlay = container.querySelector('[data-special-stable-center-key="0-0"]')
    expect(overlay).not.toBeNull()
    expect(overlay?.classList.contains('special-stable-center-built')).toBe(true)
    expect(overlay?.querySelector('.res-icon-barn')).not.toBeNull()
    expect(overlay?.classList.contains('special-stable-center-candidate')).toBe(false)
    expect(overlay?.classList.contains('special-stable-center-selected')).toBe(false)
    expect(overlay?.getAttribute('data-player-color')).toBe('green')
  })

  it('does not toggle specialStable when a built overlay is clicked (not selectable)', () => {
    const player = createPlayer()
    const toggleSpecialStable = vi.fn()
    const { container } = render(
      <FarmBoard
        {...createProps(player, {
          farmCells: [{ key: '2-2', type: 'post' }],
          builtSpecialStableKeys: new Set(['0-0']),
        }, {
          toggleSpecialStable,
        })}
      />,
    )

    const overlay = container.querySelector('[data-special-stable-center-key="0-0"]')
    expect(overlay).not.toBeNull()
    fireEvent.click(overlay!)
    expect(toggleSpecialStable).not.toHaveBeenCalled()
    expect(overlay?.classList.contains('special-stable-center-candidate')).toBe(false)
  })

  it('renders the built overlay even when the board is not interactive', () => {
    const player = createPlayer()
    const { container } = render(
      <FarmBoard
        {...createProps(player, {
          isInteractive: false,
          farmCells: [{ key: '2-2', type: 'post' }],
          builtSpecialStableKeys: new Set(['0-0']),
        })}
      />,
    )

    const overlay = container.querySelector('[data-special-stable-center-key="0-0"]')
    expect(overlay?.classList.contains('special-stable-center-built')).toBe(true)
  })
})
