// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { getPlayerPanelSupplySummary } from '../../../../shared/domain/player-panel-summary'
import { renderToStaticMarkup } from 'react-dom/server'
import type { FenceSegment, GameState, PlayerState, Resource } from '../../../../shared/contract/types'
import { FarmBoard, type FarmBoardProps } from '../FarmBoard'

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

const stats = (): PlayerState['stats'] => ({
  placedFarmers: 0,
  firstPlayerCount: 0,
  totalRoomsBuilt: 0,
  totalMajorBuilt: 0,
  totalMinorBuilt: 0,
  totalOccupationBuilt: 0,
  harvestedGrain: 0,
  harvestedVegetable: 0,
  resourcesFromBoard: {},
  resourcesFromCards: {},
  resourcesConverted: {},
  foodFromConversion: {},
  draftHistory: [],
  draftDiscarded: [],
})

const ownFence = (ownerPlayerId: string, edge: string): FenceSegment => ({
  edge,
  type: 'fence',
  source: { kind: 'own', ownerPlayerId },
})

const borrowedFence = (ownerPlayerId: string, edge: string): FenceSegment => ({
  edge,
  type: 'fence',
  source: { kind: 'borrowed', ownerPlayerId },
})

const player = (overrides: Partial<PlayerState> = {}): PlayerState => ({
  id: overrides.id ?? 'p1',
  name: overrides.name ?? 'Alice',
  color: overrides.color ?? 'red',
  resources: resources(),
  workers: [
    { id: '1', isActive: true, isNewborn: false },
    { id: '2', isActive: true, isNewborn: false },
    { id: '3', isActive: false, isNewborn: false },
    { id: '4', isActive: false, isNewborn: false },
    { id: '5', isActive: false, isNewborn: false },
  ],
  rooms: 2,
  houseType: 'wood',
  fields: [],
  roomTiles: [],
  stableTiles: [],
  improvements: [],
  minorHand: [],
  minorPlayed: [],
  occupationHand: [],
  occupationPlayed: [],
  extraOccupationsFromCards: [],
  playedCards: [],
  houseAnimals: {},
  stableAnimals: {},
  pastures: [],
  fenceSegments: [],
  majorEffects: { wellRounds: 0 },
  startPlayer: false,
  activeModifiers: [],
  cardStates: {},
  stats: stats(),
  supplyTokensConsumed: {},
  ...overrides,
})

const farmBoardProps = (
  state: GameState,
  viewedPlayerId: string,
  viewOverrides: Partial<FarmBoardProps['view']> = {},
): FarmBoardProps => {
  const currentPlayer = state.players[state.currentPlayerIndex]!
  const displayPlayer = state.players.find((p) => p.id === viewedPlayerId)!
  return {
    view: {
      locale: 'en',
      players: state.players,
      currentPlayer,
      displayPlayer,
      visiblePlayerIds: [currentPlayer.id],
      playerPanelSummary: getPlayerPanelSupplySummary(state, displayPlayer),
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
    },
  }
}

describe('FarmBoard fence summary display', () => {
  it('renders the viewed borrower and donor fence ratios from player panel summary', () => {
    const borrower = player({
      fenceSegments: [
        ...Array.from({ length: 15 }, (_, index) => ownFence('p1', `H-0-${index}`)),
        borrowedFence('p2', 'V-0-0'),
        borrowedFence('p2', 'V-0-1'),
      ],
    })
    const donor = player({
      id: 'p2',
      name: 'Bob',
      color: 'blue',
      supplyTokensConsumed: { fence: 2 },
    })
    const state = { players: [borrower, donor], actionSpaces: [], currentPlayerIndex: 0 } as unknown as GameState

    const borrowerHtml = renderToStaticMarkup(
      <FarmBoard {...farmBoardProps(state, 'p1')} />,
    )
    const donorHtml = renderToStaticMarkup(
      <FarmBoard {...farmBoardProps(state, 'p2')} />,
    )

    expect(borrowerHtml).toContain('>17/17<')
    expect(donorHtml).toContain('>0/13<')
  })

  it('keeps borrowed fence edges colored by the donor while showing borrower capacity', () => {
    const borrower = player({
      fenceSegments: [borrowedFence('p2', 'V-0-0')],
    })
    const donor = player({
      id: 'p2',
      name: 'Bob',
      color: 'blue',
      supplyTokensConsumed: { fence: 1 },
    })
    const state = { players: [borrower, donor], actionSpaces: [], currentPlayerIndex: 0 } as unknown as GameState

    const html = renderToStaticMarkup(
      <FarmBoard
        {...farmBoardProps(state, 'p1', {
          farmCells: [{ key: 'fence-v-0-0', type: 'fence-v', fenceId: 'V-0-0' }],
          existingFenceSet: new Set(['V-0-0']),
        })}
      />,
    )

    expect(html).toContain('>1/16<')
    expect(html).toMatch(/farm-fence-v[^"]*\bactive\b[^"]*\bfence\b/)
    expect(html).toContain('data-player-color="blue"')
  })
})

describe('FarmBoard waterways', () => {
  const canalCells: FarmBoardProps['view']['farmCells'] = [
    { key: 'river', type: 'fence-v', fenceId: 'V-0-5' },
    { key: 'shared', type: 'fence-v', fenceId: 'V-0-4' },
    { key: 'open', type: 'fence-h', fenceId: 'H-1-3' },
    { key: 'dry', type: 'fence-h', fenceId: 'H-1-0' },
  ]
  const renderCanals = (isInteractive: boolean) => {
    const owner = player({ canals: ['V-0-4'], fenceSegments: [ownFence('p1', 'V-0-4')] })
    const state = { players: [owner], actionSpaces: [], currentPlayerIndex: 0 } as unknown as GameState
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(<FarmBoard {...farmBoardProps(state, 'p1', {
      farmCells: canalCells,
      existingFenceSet: new Set(['V-0-4']),
      waterways: new Map([['V-0-5', 'river'], ['V-0-4', 'canal']]),
      pendingCanalSet: new Set(['H-1-3']),
      canalSelectableSet: new Set(['H-1-3']),
      isInteractive,
    })} />)
    return (edge: string) => host.querySelector(`[data-fence-edge="${edge}"]`)!
  }

  it('draws the river, a canal that shares its edge with a fence, and a chosen canal', () => {
    const cell = renderCanals(true)
    expect(cell('V-0-5').querySelector('.farm-water')?.getAttribute('data-water')).toBe('river')
    expect(cell('V-0-4').querySelector('.farm-water')?.getAttribute('data-water')).toBe('canal')
    expect(cell('V-0-4').classList.contains('active')).toBe(true)
    expect(cell('H-1-3').querySelector('.farm-water')?.getAttribute('data-water')).toBe('pending')
    const button = cell('H-1-3').querySelector('button')
    expect(button?.getAttribute('aria-label')).toBe('Horizontal canal at row 2, column 4')
    expect(button?.getAttribute('aria-pressed')).toBe('true')
    expect(cell('H-1-0').querySelector('.farm-water, button')).toBeNull()
  })

  it('keeps canals visible but closed to input on a farm that cannot be edited', () => {
    const cell = renderCanals(false)
    expect(cell('V-0-4').querySelector('.farm-water')?.getAttribute('data-water')).toBe('canal')
    expect(cell('H-1-3').querySelector('.farm-water, button')).toBeNull()
  })
})
