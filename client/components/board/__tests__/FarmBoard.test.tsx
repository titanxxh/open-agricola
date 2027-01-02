// @vitest-environment jsdom
import { installOfficialCardRegistry } from '../../../../shared/cards/__tests__/card-environment'

installOfficialCardRegistry()


import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { GameState, InteractionAnimalReorgZone, PlayerState, Resource } from '../../../../shared/contract/types'
import { FarmBoard, type FarmBoardProps } from '../FarmBoard'
import {
  loadCardsManifest,
  type CardsManifestPayload,
} from '../../../services/card-meta'
import { cardsManifestFixture } from '../../../__tests__/cards-manifest-fixture'
import { CardRegistry } from '../../../../shared/cards/registry'
import { ALL_CARD_IMPLS } from '../../../../shared/cards/register-all'
import { withActiveRegistry } from '../../../../shared/cards/active-registry'
import { collectCardStatePresentation } from '../../../../shared/cards/card-state-presentation'
import { projectParentCardState } from '../../../../shared/parents/father-completion'
import { buildFarmBoardProjection } from '../../../app/farm-board-projection'
import { getPlayedCardKeys } from '../../../../shared/domain/player'
import { publicAssetUrl } from '../../../utils/public-asset-url'

const manifestEntry = (
  id: string,
  name: string,
  type: 'occupation' | 'minor',
): CardsManifestPayload[string] => ({
  meta: { id, name, deck: id[0] ?? 'A', number: Number(id.slice(1, 4)) || 0, type },
  module: '',
  reaches: [],
})

beforeAll(async () => {
  const manifest: CardsManifestPayload = {
    A102_Grocer: manifestEntry('A102_Grocer', 'Grocer', 'occupation'),
    A105_BarrowPusher: manifestEntry('A105_BarrowPusher', 'Barrow Pusher', 'occupation'),
    A106_SlurrySpreader: manifestEntry('A106_SlurrySpreader', 'Slurry Spreader', 'occupation'),
    A108_MushroomCollector: manifestEntry('A108_MushroomCollector', 'Mushroom Collector', 'occupation'),
    B034_SpecialFood: manifestEntry('B034_SpecialFood', 'Special Food', 'minor'),
    C022_BasketChair: manifestEntry('C022_BasketChair', 'Basket Chair', 'minor'),
    C011_WildlifeReserve: manifestEntry('C011_WildlifeReserve', 'Wildlife Reserve', 'minor'),
    C148_MudWallower: manifestEntry('C148_MudWallower', 'Mud Wallower', 'occupation'),
    C146_WorkshopAssistant: manifestEntry('C146_WorkshopAssistant', 'Workshop Assistant', 'occupation'),
    D075_WoodField: manifestEntry('D075_WoodField', 'Wood Field', 'minor'),
    M027_GardenPath: manifestEntry('M027_GardenPath', 'Garden Path', 'minor'),
    M033_NightPasture: manifestEntry('M033_NightPasture', 'Night Pasture', 'minor'),
    M034_HomeWood: manifestEntry('M034_HomeWood', 'Home Wood', 'minor'),
    M035_HorseTrough: manifestEntry('M035_HorseTrough', 'Horse Trough', 'minor'),
    M084_BogPony: manifestEntry('M084_BogPony', 'Bog Pony', 'minor'),
    D159_ReedSeller: manifestEntry('D159_ReedSeller', 'Reed Seller', 'occupation'),
  }
  await loadCardsManifest(cardsManifestFixture(manifest))
})

afterEach(() => cleanup())

describe('nearby card targets', () => {
  it('shares position selection with the chronological card without moving that card', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['D075_WoodField']
    const tile = { row: -1, col: 4075, sourceCard: 'D075_WoodField', cardFieldSlot: 0 }
    const togglePositionSelection = vi.fn()
    const props = createFarmBoardProps(player, {
      cardFieldTargets: [{ tile, stacks: [{ kind: 'wood', remaining: 2 }] }],
      pendingPositionSelections: new Set(['-1-4075']),
    }, { togglePositionSelection })
    const { container, rerender } = render(<FarmBoard {...props} />)
    const tray = screen.getByRole('region', { name: 'Card targets' })
    const target = within(tray).getByRole('button', { name: /Wood 2/ })
    expect(target).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(target)
    expect(togglePositionSelection).toHaveBeenCalledExactlyOnceWith(tile)
    rerender(<FarmBoard {...props} view={{ ...props.view, pendingPositionSelections: new Set() }} />)
    expect(target).toHaveAttribute('aria-pressed', 'false')
    expect(Array.from(container.querySelectorAll('[data-played-card-key]')).map(node => node.getAttribute('data-played-card-key')))
      .toEqual(['minor:D075_WoodField'])
  })

  it('retains distinct same-card and borrowed animal zone IDs, and hides all controls in public views', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['C011_WildlifeReserve']
    const zones: InteractionAnimalReorgZone[] = [
      { id: 'card:one', zoneType: 'card', cardId: 'C011_WildlifeReserve', capacity: 2, animalType: null, animalCount: 0, allowedAnimalType: null },
      { id: 'card:two', zoneType: 'card', cardId: 'C011_WildlifeReserve', capacity: 1, animalType: 'sheep', animalCount: 1, allowedAnimalType: 'sheep' },
      { id: 'card:borrowed', zoneType: 'card', cardId: 'A102_Grocer', ownerPlayerId: 'p2', animalOwnerPlayerId: 'p1', displaySource: 'borrowed-played-card', capacity: 1, animalType: null, animalCount: 0 },
    ]
    const adjustReorgAnimal = vi.fn()
    const props = createFarmBoardProps(player, {
      isReorgActive: true, animalReorg: { zones, confirmDiscard: false },
      reorgRemaining: { sheep: 2, boar: 0, cattle: 0, horse: 0 },
    }, { adjustReorgAnimal })
    const { container, rerender } = render(<FarmBoard {...props} />)
    const tray = screen.getByRole('region', { name: 'Card targets' })
    const controls = tray.querySelectorAll('[data-card-animal-zone]')
    expect(Array.from(controls).map(node => node.getAttribute('data-card-animal-zone'))).toEqual(['card:one', 'card:two', 'card:borrowed'])
    expect(Array.from(container.querySelectorAll('[data-card-animal-draft-zone]')).map(node => node.getAttribute('data-card-animal-draft-zone')))
      .toEqual(['card:one', 'card:two'])
    const borrowed = tray.querySelector<HTMLElement>('[data-card-animal-zone="card:borrowed"]')
    if (!borrowed) throw new Error('Expected borrowed zone')
    fireEvent.click(within(borrowed).getByRole('button', { name: 'Add Sheep' }))
    expect(adjustReorgAnimal).toHaveBeenCalledExactlyOnceWith('card:borrowed', 'sheep', 1)
    rerender(<FarmBoard {...props} view={{ ...props.view, isInteractive: false }} />)
    expect(screen.queryByRole('region', { name: 'Card targets' })).toBeNull()
  })
})

import { getPlayerPanelSupplySummary } from '../../../../shared/domain/player-panel-summary'
import { t } from '../../../../shared/i18n'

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

const createPlayer = (id: string, name: string, color: PlayerState['color']): PlayerState => ({
  id,
  name,
  color,
  resources: { ...resources(), wood: 2 },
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
  occupationPlayed: [],houseAnimals: {},
  stableAnimals: {},
  pastures: [],
  fenceSegments: [],
  majorEffects: { wellRounds: 0 },
  startPlayer: false,
  activeModifiers: [],
  cardStates: {},
})

const registry = new CardRegistry()
for (const [id, impl] of Object.entries(ALL_CARD_IMPLS)) registry.loadImpl(id, impl)
const recordedPresentation = (player: PlayerState) => withActiveRegistry(registry, () => ({
  ...collectCardStatePresentation(player),
  ...(player.parentCards ? projectParentCardState(player) : {}),
}))

const createFarmBoardProps = (
  player: PlayerState,
  viewOverrides: Partial<FarmBoardProps['view']> = {},
  actionOverrides: Partial<FarmBoardProps['actions']> = {},
): FarmBoardProps => {
  const displayPlayer = { ...player, playedCardChronology: getPlayedCardKeys(player), cardStatePresentation: recordedPresentation(player) }
  const projected = buildFarmBoardProjection({
    displayPlayer,
    interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
    selectionInteraction: null,
    players: [player],
  })
  return {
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
    lockedTileKeys: projected.lockedTileKeys,
    publicCardMarkers: projected.publicCardMarkers,
    farmTerrainMarkerMap: projected.farmTerrainMarkerMap,
    parentCardDisplays: projected.parentCardDisplays,
    playedCardDisplays: projected.playedCardDisplays,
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
  }
}

describe('FarmBoard', () => {
  it('exposes separate keyboard and touch controls for fence edges with selected feedback', () => {
    const toggleFenceEdge = vi.fn()
    const props = createFarmBoardProps(createPlayer('p1', 'Player 1', 'red'), {
      farmCells: [{ key: '0-1', type: 'fence-h', fenceId: 'H-0-0' }, { key: '1-0', type: 'fence-v', fenceId: 'V-0-0' }],
      fenceSelectableSet: new Set(['H-0-0', 'V-0-0']),
    }, { toggleFenceEdge })
    const view = render(<FarmBoard {...props} />)
    const horizontal = screen.getByRole('button', { name: 'Horizontal fence at row 1, column 1' })
    const vertical = screen.getByRole('button', { name: 'Vertical fence at row 1, column 1' })
    expect(horizontal).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(horizontal)
    expect(toggleFenceEdge).toHaveBeenCalledExactlyOnceWith('H-0-0')
    fireEvent.click(vertical)
    expect(toggleFenceEdge).toHaveBeenLastCalledWith('V-0-0')
    view.rerender(<FarmBoard {...props} view={{ ...props.view, pendingFenceSet: new Set(['H-0-0']) }} />)
    expect(horizontal).toHaveAttribute('aria-pressed', 'true')
    view.rerender(<FarmBoard {...props} view={{ ...props.view, isInteractive: false }} />)
    expect(screen.queryByRole('button', { name: 'Horizontal fence at row 1, column 1' })).not.toBeInTheDocument()
  })

  it('highlights only the hand card named by the interaction', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    player.occupationHand = ['A102_Grocer', 'A105_BarrowPusher']

    const { container, rerender } = render(
      <FarmBoard
        {...createFarmBoardProps(player, { highlightedHandCardId: 'A105_BarrowPusher' })}
      />,
    )

    expect(container.querySelector('[data-card-anchor="A105_BarrowPusher"]')).toHaveClass('selected')
    expect(container.querySelector('[data-card-anchor="A102_Grocer"]')).not.toHaveClass('selected')

    rerender(<FarmBoard {...createFarmBoardProps(player)} />)
    expect(container.querySelectorAll('.player-card.selected')).toHaveLength(0)
  })

  it('keeps zero-valued resource slots readable while emphasizing non-zero values', () => {
    const player = createPlayer('p1', 'Player 1', 'red')

    render(<FarmBoard {...createFarmBoardProps(player)} />)

    expect(screen.getByLabelText('Wood: 2')).toHaveClass('is-nonzero')
    expect(screen.getByLabelText('Clay: 0')).toHaveClass('is-zero')
    expect(screen.getByLabelText('Begging: 0')).toHaveClass('is-zero')
  })

  it('shows played-card statistics inline when requested for mobile', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    player.minorPlayed = ['B034_SpecialFood']
    player.cardStates = {
      B034_SpecialFood: {
        extraData: {
          resourceStats: {
            used: 1,
            gained: {},
            paid: {},
            saved: { wood: 2 },
            receivedPayment: {},
            paidToOthers: {},
          },
        },
      },
    }

    const { container } = render(
      <FarmBoard
        {...createFarmBoardProps(player)}
        inlineCardStats
      />,
    )

    expect(screen.getByText('Used')).toBeVisible()
    expect(screen.getByText('Saved')).toBeVisible()
    expect(container.querySelector('.played-card-stats-inline [data-resource="wood"]'))
      .toHaveAttribute('data-amount', '2')
  })

  it('keeps the active farm-selection draft visible alongside cards', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    const togglePositionSelection = vi.fn()

    const { container } = render(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{
            key: 'tile-0-0',
            type: 'tile',
            tileRow: 0,
            tileCol: 0,
            tileKey: '0-0',
            isPositionSelectable: true,
          }],
          positionSelectableSet: new Set(['0-0']),
          pendingPositionSelections: new Set(['0-0']),
        }, {
          togglePositionSelection,
        })}
      />,
    )

    const tile = container.querySelector('[data-farm-tile-key="0-0"]')
    expect(tile).toBeVisible()
    expect(tile).toHaveClass('position-selected')
    expect(container.querySelector('.hand-cards')).toBeVisible()

    fireEvent.click(tile!)

    expect(togglePositionSelection).toHaveBeenCalledWith({ row: 0, col: 0 })
  })

  it('keeps interaction-relevant hand cards operable alongside the farm', () => {
    const player = {
      ...createPlayer('p1', 'Player 1', 'red'),
      minorHand: ['B034_SpecialFood'],
    }
    const resolveChoice = vi.fn()

    const { container } = render(
      <FarmBoard
        {...createFarmBoardProps(player, {
          activePlayerId: player.id,
          isSelectingMinor: true,
          selectableMinorIds: new Set(['B034_SpecialFood']),
        }, {
          resolveChoice,
        })}
      />,
    )

    expect(container.querySelector('.farm-grid')).toBeVisible()
    const card = container.querySelector('[data-id="B034_SpecialFood"]')
    expect(card).toBeVisible()

    fireEvent.click(card!)

    expect(resolveChoice).toHaveBeenCalledWith('B034_SpecialFood')
  })

  it('renders extension spaces inside the farm grid and submits real coordinates', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    player.farmyardExtensions = [{
      id: 'ext-1',
      sourceCardId: 'M050_FarmExtension',
      tiles: [{ row: -1, col: 0 }, { row: -1, col: 1 }],
    }]
    const togglePositionSelection = vi.fn()

    const { container } = render(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmGridColumns: 3,
          farmCells: [
            { key: '0-0', type: 'post' },
            { key: '0-1', type: 'fence-h', fenceId: 'H--1-0' },
            { key: '0-2', type: 'post' },
            { key: '1-0', type: 'fence-v', fenceId: 'V--1-0' },
            { key: '1-1', type: 'tile', tileRow: -1, tileCol: 0, tileKey: '-1-0', isPositionSelectable: true },
            { key: '1-2', type: 'fence-v', fenceId: 'V--1-1' },
            { key: '2-0', type: 'post' },
            { key: '2-1', type: 'fence-h', fenceId: 'H-0-0' },
            { key: '2-2', type: 'post' },
          ],
        }, {
          togglePositionSelection,
        })}
      />,
    )
    const grid = container.querySelector('.farm-grid')
    const tile = container.querySelector('[data-farm-tile-key="-1-0"]')

    expect(grid).not.toBeNull()
    expect(tile).not.toBeNull()
    expect(grid!.contains(tile)).toBe(true)
    expect(tile).toHaveAttribute('title', 'Empty')

    fireEvent.click(tile!)
    expect(togglePositionSelection).toHaveBeenCalledWith({ row: -1, col: 0 })
  })

  it('renders a subtle selected icon inside selected farm-position tiles', () => {
    const player = createPlayer('p1', 'Player 1', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: '1-1', type: 'tile', tileRow: -1, tileCol: 0, tileKey: '-1-0', isPositionSelectable: true }],
          pendingPositionSelections: new Set(['-1-0']),
        })}
      />,
    )

    expect(html).toMatch(/farm-tile[^"]*\bposition-selected\b/)
    expect(html).toContain('farm-position-selected-icon')
  })

  it('renders supply capacities with icons in the compact resource panel', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(player)} />,
    )

    expect(html).toContain('res-icon-child')
    expect(html).toContain('res-icon-room-wood')
    expect(html).toContain('res-icon-child-free')
    expect(html).toContain('>2/5<')
    expect(html).toContain('>0/15<')
    expect(html).toContain('>0/4<')
    expect(html).not.toContain('res-compact-label')
  })

  it('renders Farmers of the Moor terrain and resource chips when present', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.resources = { ...player.resources, fuel: 0, horse: 0 }
    player.farmTerrain = [
      { row: 0, col: 0, kind: 'forest' },
      { row: 0, col: 1, kind: 'moor' },
    ]

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [
            { key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', terrain: { row: 0, col: 0, kind: 'forest' } },
            { key: 'tile-0-1', type: 'tile', tileRow: 0, tileCol: 1, tileKey: '0-1', terrain: { row: 0, col: 1, kind: 'moor' } },
          ],
        })}
      />,
    )

    expect(html).toContain('farm-terrain-forest')
    expect(html).toContain('farm-terrain-moor')
    expect(html).toContain('farm-terrain-sprite-forest')
    expect(html).toContain('farm-terrain-sprite-moor')
    expect(html).toContain('Forest')
    expect(html).toContain('Moor')
    expect(html).toContain('res-icon-fuel')
    expect(html).toContain('res-icon-horse')
  })

  it('renders card terrain markers inside their terrain tiles', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.farmTerrain = [
      { row: 0, col: 0, kind: 'forest' },
      { row: 0, col: 1, kind: 'forest' },
    ]
    player.cardStates = {
      M053_ForestHut: {
        counters: {},
        infobox: undefined,
        stack: [],
        extraData: {
          farmTerrainMarkers: [{
            row: 0,
            col: 0,
            kind: 'person',
            workerId: '3',
            sourceCard: 'M053_ForestHut',
          }],
        },
      },
    }

    const boardOverrides = {
      farmCells: [
        {
          key: 'tile-0-0',
          type: 'tile',
          tileRow: 0,
          tileCol: 0,
          tileKey: '0-0',
          terrain: { row: 0, col: 0, kind: 'forest' },
          terrainMarkers: [{ row: 0, col: 0, kind: 'person', workerId: '3', sourceCard: 'M053_ForestHut' }],
        },
        { key: 'tile-0-1', type: 'tile', tileRow: 0, tileCol: 1, tileKey: '0-1', terrain: { row: 0, col: 1, kind: 'forest' }, terrainMarkers: [] },
      ],
    }
    const htmlWith = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(player, boardOverrides)} />,
    )
    expect(htmlWith).toContain('data-testid="farm-terrain-marker-M053_ForestHut-0-0"')
    expect(htmlWith).not.toContain('data-testid="farm-terrain-marker-M053_ForestHut-0-1"')

    const playerWithoutMarker: PlayerState = {
      ...player,
      cardStates: {
        M053_ForestHut: {
          counters: {},
          infobox: undefined,
          stack: [],
          extraData: { farmTerrainMarkers: [] },
        },
      },
    }
    const boardOverridesWithoutMarker = {
      farmCells: [
        { key: 'tile-0-0', type: 'tile' as const, tileRow: 0, tileCol: 0, tileKey: '0-0', terrain: { row: 0, col: 0, kind: 'forest' as const }, terrainMarkers: [] },
        { key: 'tile-0-1', type: 'tile' as const, tileRow: 0, tileCol: 1, tileKey: '0-1', terrain: { row: 0, col: 1, kind: 'forest' as const }, terrainMarkers: [] },
      ],
    }
    const htmlWithout = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(playerWithoutMarker, boardOverridesWithoutMarker)} />,
    )
    expect(htmlWithout).not.toContain('farm-terrain-marker-M053_ForestHut')
  })

  it('shows an arrow instead of the lock on a farm space that borders pastures', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.farmyardSpaceStates = [
      { spaceKey: '0-1', sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true },
      { spaceKey: '0-2', sourceCardId: 'M070_MoorArchaeology', kind: 'blocked-farmyard-space', blocksPlacement: true },
    ]
    const { farmCells } = buildFarmBoardProjection({
      displayPlayer: { ...player, lockedFarmTileKeys: ['0-1', '0-2'] } as PlayerState,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      selectionInteraction: null,
    })

    const { container } = render(<FarmBoard {...createFarmBoardProps(player, { farmCells })} />)
    const space = (key: string) => container.querySelector(`[data-farm-tile-key="${key}"]`)!

    expect(space('0-1').querySelector('[data-testid="farm-terrain-marker-G012_EelFarm-0-1"]')?.getAttribute('title')).toBe('Eel Farm')
    expect(space('0-1').querySelector('.farm-cell-lock-icon')).toBeNull()
    expect(space('0-2').querySelector('.farm-cell-lock-icon')).not.toBeNull()
    expect(container.querySelectorAll('.farm-terrain-marker-arrow')).toHaveLength(1)
  })

  it('shows the goods and points that cards leave on farm spaces', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.roomTiles = [{ row: 1, col: 0 }, { row: 2, col: 0 }]
    player.farmyardSpaceStates = [
      { spaceKey: '0-1', sourceCardId: 'H032_ParkBench', kind: 'blocked-farmyard-space', resources: { wood: 1 }, blocksPlacement: true },
      { spaceKey: '0-2', sourceCardId: 'M070_MoorArchaeology', kind: 'blocked-farmyard-space', bonusVp: 1, blocksPlacement: true },
      { spaceKey: '0-3', sourceCardId: 'M092_AridField', kind: 'farmyard-goods-token', resources: { fuel: 1, food: 1 } },
      { spaceKey: '0-3', sourceCardId: 'A040_PottersYard', kind: 'farmyard-goods-token', resources: { clay: 1 } },
      { spaceKey: '0-4', sourceCardId: 'M111_NoTillFarming', kind: 'non-field-crop-space', crop: { kind: 'grain', remaining: 2 } },
    ]
    player.minorPlayed = ['F039_Cookies']
    player.cardStates = { F039_Cookies: { extraData: { foodRooms: ['1-0'] } } }

    const { farmCells } = buildFarmBoardProjection({
      displayPlayer: { ...player, cardStatePresentation: recordedPresentation(player) } as PlayerState,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      selectionInteraction: null,
    })

    const { container } = render(<FarmBoard {...createFarmBoardProps(player, { farmCells })} />)
    const goods = Array.from(container.querySelectorAll('[data-farm-space-goods]')).map(marker => [
      marker.closest('[data-farm-tile-key]')?.getAttribute('data-farm-tile-key'),
      marker.getAttribute('title'),
      Array.from(marker.querySelectorAll('[data-resource]')).map(item => `${item.getAttribute('data-amount')} ${item.getAttribute('data-resource')}`),
    ])

    expect(goods).toEqual([
      ['0-1', 'Park Bench', ['1 wood']],
      ['0-2', 'Moor Archaeology', ['1 bonusVp']],
      ['0-3', 'Arid Field', ['1 food', '1 fuel']],
      ['0-3', 'Potter\'s Yard', ['1 clay']],
      ['1-0', 'Cookies', ['1 food']],
    ])
  })

  it.each([
    { locale: 'en', labelKey: undefined, expectedLabel: 'Garden Path' },
    { locale: 'en', labelKey: 'cardFaces.M027_GardenPath.name', expectedLabel: 'Garden Path' },
    { locale: 'zh', labelKey: 'cardFaces.M027_GardenPath.name', expectedLabel: '花园小径' },
    { locale: 'zh', labelKey: 'missing.marker.name', expectedLabel: 'Garden Path' },
  ])('renders a public marker with locale=$locale and key=$labelKey', ({ locale, labelKey, expectedLabel }) => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.cardStates = {
      M027_GardenPath: {
        counters: {},
        infobox: undefined,
        stack: [],
        extraData: {
          publicCardMarkers: [{
            id: 'garden-path',
            label: 'Garden Path',
            labelKey,
            score: -1,
            sourceCardId: 'M027_GardenPath',
            sourcePlayerId: 'p2',
          }],
        },
      },
    }

    const html = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(player, { locale })} />,
    )

    expect(html).toContain('data-testid="player-public-card-markers"')
    expect(html).toContain('data-testid="public-card-marker-M027_GardenPath-garden-path"')
    expect(html).toContain(expectedLabel)
    expect(html).toContain(`title="${expectedLabel} -1"`)
    expect(html).not.toContain('farm-terrain-marker-M027_GardenPath')
  })

  it.each([false, true])('shows only the server-provided ordinary room holder with reorganization=%s', isReorgActive => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }]
    player.houseAnimals = { '1-0': 'sheep' }
    const zones: InteractionAnimalReorgZone[] = [
      { id: 'house:1-0', zoneType: 'house', farmPosition: { row: 1, col: 0 }, animalType: 'sheep', animalCount: 1, capacity: 1, occupancyGroup: 'house:p1', occupiedZoneLimit: 1 },
    ]
    const displayPlayer = { ...player, roomAnimalZones: zones }
    const animalReorg = isReorgActive ? { zones, confirmDiscard: false } : null
    const projection = buildFarmBoardProjection({ displayPlayer,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] }, selectionInteraction: null,
      players: [player], animalReorg,
    })
    render(<FarmBoard {...createFarmBoardProps(player, { ...projection, isReorgActive, animalReorg })} />)
    expect(screen.queryByTestId('room-animal-0-0')).toBeNull()
    const petRoom = screen.getByTestId('room-animal-1-0')
    expect(petRoom.querySelector('.res-icon-sheep')).not.toBeNull()
    expect(within(petRoom).queryAllByRole('button')).toHaveLength(isReorgActive ? 8 : 0)
  })

  it('allows Animal Tamer to add an animal to a separate room', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }]
    player.houseAnimals = { '0-0': 'sheep' }
    const adjustReorgAnimal = vi.fn()
    render(<FarmBoard {...createFarmBoardProps(player, {
      farmCells: player.roomTiles.map(tile => ({ key: `tile-${tile.row}-${tile.col}`, type: 'tile', tileRow: tile.row, tileCol: tile.col, tileKey: `${tile.row}-${tile.col}`, isRoom: true })),
      isReorgActive: true,
      houseDisplayMap: new Map([
        ['0-0', { animalType: 'sheep', animalCount: 1 }],
        ['1-0', { animalType: null, animalCount: 0 }],
      ]),
      reorgRemaining: { sheep: 0, boar: 1, cattle: 0, horse: 0 },
      animalReorg: { confirmDiscard: false, zones: [
        { id: 'house:0-0', zoneType: 'house', animalType: 'sheep', animalCount: 1, capacity: 1, occupancyGroup: 'house:p1', occupiedZoneLimit: 2 },
        { id: 'house:1-0', zoneType: 'house', animalType: null, animalCount: 0, capacity: 1, occupancyGroup: 'house:p1', occupiedZoneLimit: 2 },
      ] },
    }, { adjustReorgAnimal })} />)
    const emptyRoom = screen.getByTestId('room-animal-1-0')
    const boarAddition = within(emptyRoom).getAllByRole('button', { name: '+' })[1]!
    expect(boarAddition.hasAttribute('disabled')).toBe(false)
    fireEvent.click(boarAddition)
    expect(adjustReorgAnimal).toHaveBeenCalledWith('house:1-0', 'boar', 1)
  })

  it('offers the reserved places of a pasture and an unfenced stable only to their species', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.stableTiles = [{ row: 0, col: 4 }]
    player.pastures = [
      { id: 'full', tiles: [{ row: 2, col: 4 }], animalType: 'sheep', animalCount: 2 },
      { id: 'boar', tiles: [{ row: 2, col: 3 }], animalType: 'boar', animalCount: 2 },
    ]
    const reservedCapacity = { sheep: 2 }
    const zones: InteractionAnimalReorgZone[] = [
      { id: 'full', zoneType: 'pasture', animalType: 'sheep', animalCount: 2, capacity: 2, reservedCapacity },
      { id: 'boar', zoneType: 'pasture', animalType: 'boar', animalCount: 2, capacity: 2, reservedCapacity },
      { id: 'stable:0-4', zoneType: 'stable', animalType: 'sheep', animalCount: 1, capacity: 1, reservedCapacity: { sheep: 1 } },
    ]
    const animalReorg = { zones, confirmDiscard: false }
    const projection = buildFarmBoardProjection({ displayPlayer: player,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] }, selectionInteraction: null,
      players: [player], animalReorg,
    })
    const { container } = render(<FarmBoard {...createFarmBoardProps(player, {
      ...projection, isReorgActive: true, animalReorg, reorgRemaining: { sheep: 1, boar: 1, cattle: 0, horse: 0 },
    })} />)
    const zoneAt = (tileKey: string) => {
      const info = container.querySelector<HTMLElement>(`[data-farm-tile-key="${tileKey}"] .pasture-info`)!
      const [sheep, boar] = within(info).getAllByRole('button', { name: '+' })
      return { label: info.querySelector('.pasture-count')!.textContent, sheep: !sheep!.hasAttribute('disabled'), boar: !boar!.hasAttribute('disabled') }
    }
    expect(zoneAt('2-4')).toEqual({ label: '2/4', sheep: true, boar: true })
    expect(zoneAt('2-3')).toEqual({ label: '2/2', sheep: true, boar: false })
    expect(zoneAt('0-4')).toEqual({ label: '1/2', sheep: true, boar: false })
  })

  it('renders horse as a house animal and reorg control when Farmers of the Moor is enabled', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.roomTiles = [{ row: 0, col: 0 }]
    player.houseAnimals = { '0-0': 'horse' }

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [
            { key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', isRoom: true },
          ],
          isReorgActive: true,
          houseDisplayMap: new Map([['0-0', { animalType: 'horse', animalCount: 1 }]]),
          reorgRemaining: { sheep: 0, boar: 0, cattle: 0, horse: 1 },
        })}
      />,
    )

    expect(html).toContain('res-icon-horse')
    expect(html).toContain('Horse')
  })

  it('counts horses when disabling over-capacity card-zone controls', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['C011_WildlifeReserve']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['C011_WildlifeReserve'],
          isReorgActive: true,
          reorgRemaining: { sheep: 1, boar: 0, cattle: 0, horse: 0 },
          cardDisplayMap: new Map([
            ['C011_WildlifeReserve', {
              zoneId: 'card:C011_WildlifeReserve',
              capacity: 3,
              animalType: null,
              animalCount: 3,
              animalCounts: { sheep: 1, boar: 1, horse: 1 },
              isReorgDraft: true,
            }],
          ]),
        })}
      />,
    )

    const markup = document.createElement('div')
    markup.innerHTML = html
    expect(within(markup).getByRole('button', { name: 'Add Sheep' })).toBeDisabled()
  })

  it('renders farm-position card animal zones on the farm tile instead of the played card', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['M034_HomeWood']
    player.farmTerrain = [{ row: 0, col: 0, kind: 'forest' }]

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['M034_HomeWood'],
          farmCells: [
            { key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0 },
          ],
          isReorgActive: true,
          reorgRemaining: { sheep: 0, boar: 0, cattle: 0, horse: 1 },
          farmCardDisplayMap: new Map([
            ['0-0', [{
              zoneId: 'card:M034_HomeWood@0-0',
              capacity: 1,
              animalType: 'horse',
              animalCount: 1,
              isReorgDraft: true,
            }]],
          ]),
        })}
      />,
    )

    expect(html).toContain('data-testid="farm-card-reorg-card:M034_HomeWood@0-0"')
    expect(html).toContain('res-icon-horse')
    expect(html).not.toContain('played-card-reorg')
  })

  it('renders empty farm-position card animal zones outside reorg', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['M035_HorseTrough']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['minor:M035_HorseTrough'],
          farmCells: [
            { key: 'tile-1-2', type: 'tile', tileRow: 1, tileCol: 2 },
          ],
          farmCardDisplayMap: new Map([
            ['1-2', [{
              zoneId: 'card:M035_HorseTrough@1-2',
              capacity: 2,
              animalType: 'horse',
              animalCount: 0,
              allowedAnimalType: 'horse',
              isReorgDraft: false,
            }]],
          ]),
        })}
      />,
    )

    expect(html).toContain('data-testid="farm-card-reorg-card:M035_HorseTrough@1-2"')
    expect(html).toContain('res-icon-horse')
    expect(html).toContain('/2')
    expect(html).not.toContain('pasture-controls')
  })

  it('disables farm-position card animal controls rejected by zone metadata', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['M034_HomeWood']
    player.farmTerrain = [{ row: 0, col: 0, kind: 'forest' }]

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['M034_HomeWood'],
          farmCells: [
            { key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0 },
          ],
          isReorgActive: true,
          reorgRemaining: { sheep: 1, boar: 1, cattle: 0, horse: 1 },
          farmCardDisplayMap: new Map([
            ['0-0', [{
              zoneId: 'card:M034_HomeWood@0-0',
              capacity: 1,
              animalType: null,
              animalCount: 0,
              allowedAnimalTypes: ['boar', 'cattle', 'horse'],
              isReorgDraft: true,
            }]],
          ]),
        })}
      />,
    )

    expect(html).toContain(
      '<span class="pasture-control-label">Sheep</span><button disabled="">-</button><span class="pasture-control-value">0</span><button disabled="">+</button>',
    )
    expect(html).toContain(
      '<span class="pasture-control-label">Boar</span><button disabled="">-</button><span class="pasture-control-value">0</span><button>+</button>',
    )
  })

  it('renders kept Parent Cards from portrait assets', () => {
    const player = {
      ...createPlayer('p1', 'Player A', 'red'),
      parentCards: { mother: 'PR01', father: 'PS01' },
      cardStates: {
        PS01: { infobox: 'Completed', extraData: { fatherCompletedTier: 2 } },
      },
    } as PlayerState

    const html = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(player)} />,
    )

    expect(html).toContain('class="parent-cards-row"')
    expect(html).toContain('data-card-id="PR01"')
    expect(html).toContain(publicAssetUrl('/assets/parents/portrait/PR01.png'))
    expect(html).not.toContain('/assets/parents/cards/PR01.png')
    expect(html).toContain('data-card-id="PS01"')
    expect(html).toContain(publicAssetUrl('/assets/parents/portrait/PS01.png'))
    expect(html).not.toContain('/assets/parents/cards/PS01.png')
    expect(html).toContain('Completed')
    expect(html.match(/parent-card-face__slash-segment is-completed/g)).toHaveLength(2)
  })

  it('renders kept Parent Cards in the farm board locale', () => {
    const player = {
      ...createPlayer('p1', 'Player A', 'red'),
      parentCards: { mother: 'PR10', father: 'PS08' },
    } as PlayerState

    render(<FarmBoard {...createFarmBoardProps(player, { locale: 'zh' })} />)

    expect(screen.getByRole('img', { name: '母亲 PR10' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '父亲 PS08' })).toBeInTheDocument()
  })

  it('shows an enlarged portrait-built Parent Card preview on hover', () => {
    vi.useFakeTimers()
    try {
      const player = {
        ...createPlayer('p1', 'Player A', 'red'),
        parentCards: { mother: 'PR01', father: 'PS01' },
      } as PlayerState

      const { container, unmount } = render(
        <FarmBoard {...createFarmBoardProps(player)} />,
      )
      const tile = container.querySelector('[data-card-id="PR01"]')
      expect(tile).toBeTruthy()

      fireEvent.pointerOver(tile!, { pointerType: 'mouse' })
      act(() => {
        vi.advanceTimersByTime(251)
      })

      const preview = document.body.querySelector(
        '.card-hover-preview.parent-card-hover-preview',
      ) as HTMLElement | null
      expect(preview).toBeTruthy()
      expect(preview?.style.width).toBe('320px')
      expect(preview?.querySelector('img')?.getAttribute('src')).toContain(
        publicAssetUrl('/assets/parents/portrait/PR01.png'),
      )

      fireEvent.pointerOut(tile!, { pointerType: 'mouse' })
      act(() => {
        vi.advanceTimersByTime(121)
      })
      expect(
        document.body.querySelector('.card-hover-preview.parent-card-hover-preview'),
      ).toBeNull()

      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the Parent Card id in dev-mode hover previews', () => {
    vi.useFakeTimers()
    try {
      const player = {
        ...createPlayer('p1', 'Player A', 'red'),
        parentCards: { mother: 'PR01', father: 'PS01' },
      } as PlayerState

      const { container, unmount } = render(
        <FarmBoard {...createFarmBoardProps(player, { devMode: true })} />,
      )
      const tile = container.querySelector('[data-card-id="PR01"]')
      expect(tile).toBeTruthy()

      fireEvent.pointerOver(tile!, { pointerType: 'mouse' })
      act(() => {
        vi.advanceTimersByTime(251)
      })

      expect(document.body.querySelector('.card-hover-preview-id')?.textContent).toBe('PR01')

      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('lets the active pending player choose a minor improvement from hand when the turn cursor has advanced', () => {
    const activePlayer = {
      ...createPlayer('p1', 'Player A', 'red'),
      minorHand: ['B034_SpecialFood'],
    }
    const turnPlayer = createPlayer('p2', 'Player B', 'blue')
    const resolveChoice = vi.fn()

    const { container } = render(
      <FarmBoard
        {...createFarmBoardProps(activePlayer, {
          players: [activePlayer, turnPlayer],
          currentPlayer: turnPlayer,
          displayPlayer: activePlayer,
          activePlayerId: activePlayer.id,
          isSelectingMinor: true,
          isSelectingImprovementAny: true,
          selectableMinorIds: new Set(['B034_SpecialFood']),
        }, {
          resolveChoice,
        })}
      />,
    )

    fireEvent.click(container.querySelector('[data-id="B034_SpecialFood"]')!)

    expect(resolveChoice).toHaveBeenCalledWith('B034_SpecialFood')
  })

  it('renders reorg controls for card animal zones', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.occupationPlayed = ['C148_MudWallower']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['occupation:C148_MudWallower'],
          isReorgActive: true,
          reorgRemaining: { sheep: 0, boar: 0, cattle: 0 },
          cardDisplayMap: new Map([
            [
              'C148_MudWallower',
              {
                animalType: 'boar',
                animalCount: 1,
                capacity: 1,
                zoneId: 'card:C148_MudWallower',
                isReorgDraft: true,
              },
            ],
          ]),
        })}
      />,
    )

    expect(html).toContain('played-card-reorg')
    expect(html).toContain('res-icon-boar')
    expect(html).toContain('>1<span')
  })

  it('renders owned played-card animal zones outside reorg as read-only capacity', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['M033_NightPasture']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['minor:M033_NightPasture'],
          cardDisplayMap: new Map([
            [
              'M033_NightPasture',
              {
                animalType: null,
                animalCount: 0,
                capacity: 3,
                zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p1',
                isReorgDraft: false,
              },
            ],
          ]),
        })}
      />,
    )

    expect(html).toContain('played-card-readonly-animals')
    expect(html).toContain('0/3')
    expect(html).not.toContain('played-card-reorg')
  })

  it('renders mixed animals in owned played-card animal zones outside reorg', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['M033_NightPasture']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['minor:M033_NightPasture'],
          cardDisplayMap: new Map([
            [
              'M033_NightPasture',
              {
                animalType: null,
                animalCount: 2,
                animalCounts: { sheep: 1, horse: 1 },
                capacity: 3,
                zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p1',
                isReorgDraft: false,
              },
            ],
          ]),
        })}
      />,
    )

    expect(html).toContain('played-card-readonly-animals')
    expect(html).toContain('res-icon-sheep')
    expect(html).toContain('res-icon-horse')
    expect(html).toContain('/3')
  })

  it('renders mixed animals in played-card draft zones while reorganizing', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['M033_NightPasture']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['minor:M033_NightPasture'],
          isReorgActive: true,
          reorgRemaining: { sheep: 0, boar: 0, cattle: 0, horse: 0 },
          cardDisplayMap: new Map([
            [
              'M033_NightPasture',
              {
                animalType: null,
                animalCount: 2,
                animalCounts: { sheep: 1, horse: 1 },
                capacity: 3,
                zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p1',
                isReorgDraft: true,
              },
            ],
          ]),
        })}
      />,
    )

    expect(html).toContain('played-card-reorg')
    expect(html).toContain('res-icon-sheep')
    expect(html).toContain('res-icon-horse')
    expect(html).toContain('/3')
  })

  it('renders borrowed played-card animal zones from other players outside reorg', () => {
    const owner = createPlayer('p1', 'Player 1', 'red')
    const viewer = createPlayer('p2', 'Viewer', 'blue')
    owner.nameIsDefault = true
    owner.minorPlayed = ['M033_NightPasture']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(viewer, {
          locale: 'zh',
          players: [owner, viewer],
          currentPlayer: viewer,
          displayPlayer: viewer,
          borrowedPlayedCardDisplays: [
            {
              animalType: null,
              animalCount: 0,
              capacity: 1,
              zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
              cardId: 'M033_NightPasture',
              cardType: 'minor',
              ownerPlayerId: 'p1',
              animalOwnerPlayerId: 'p2',
              displayOwnerName: 'Player 1',
              displaySource: 'borrowed-played-card',
              isReorgDraft: false,
            },
          ],
        })}
      />,
    )

    expect(html).toContain('played-cards-by-others')
    expect(html).toContain('borrowed-played-card-owner">玩家 1')
    expect(html).not.toContain('borrowed-played-card-owner">Player 1')
    expect(html).toContain('data-id="M033_NightPasture"')
    expect(html).toContain('0/1')
    expect(html).not.toContain('played-card-reorg')
  })

  it('renders mixed animals in borrowed played-card zones outside reorg', () => {
    const owner = createPlayer('p1', 'Owner', 'red')
    const viewer = createPlayer('p2', 'Viewer', 'blue')
    owner.minorPlayed = ['M033_NightPasture']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(viewer, {
          players: [owner, viewer],
          currentPlayer: viewer,
          displayPlayer: viewer,
          borrowedPlayedCardDisplays: [
            {
              animalType: null,
              animalCount: 2,
              animalCounts: { sheep: 1, horse: 1 },
              capacity: 3,
              zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
              cardId: 'M033_NightPasture',
              cardType: 'minor',
              ownerPlayerId: 'p1',
              animalOwnerPlayerId: 'p2',
              displayOwnerName: 'Owner',
              displaySource: 'borrowed-played-card',
              isReorgDraft: false,
            },
          ],
        })}
      />,
    )

    expect(html).toContain('played-cards-by-others')
    expect(html).toContain('res-icon-sheep')
    expect(html).toContain('res-icon-horse')
    expect(html).toContain('/3')
  })

  it('renders reorg controls for borrowed played-card animal draft zones', () => {
    const owner = createPlayer('p1', 'Owner', 'red')
    const viewer = createPlayer('p2', 'Viewer', 'blue')
    owner.minorPlayed = ['M033_NightPasture']

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(viewer, {
          players: [owner, viewer],
          currentPlayer: viewer,
          displayPlayer: viewer,
          isReorgActive: true,
          reorgRemaining: { sheep: 0, boar: 0, cattle: 0, horse: 0 },
          borrowedPlayedCardDisplays: [
            {
              animalType: 'horse',
              animalCount: 1,
              capacity: 1,
              zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
              cardId: 'M033_NightPasture',
              cardType: 'minor',
              ownerPlayerId: 'p1',
              animalOwnerPlayerId: 'p2',
              displayOwnerName: 'Owner',
              displaySource: 'borrowed-played-card',
              isReorgDraft: true,
            },
          ],
        })}
      />,
    )

    expect(html).toContain('played-cards-by-others')
    expect(html).toContain('played-card-reorg')
    expect(html).toContain('res-icon-horse')
    const markup = document.createElement('div')
    markup.innerHTML = html
    expect(within(markup).getByRole('button', { name: 'Remove Horse' })).toBeEnabled()
  })

  it('renders M084 lying horses as read-only played-card state', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['M084_BogPony']
    player.cardStates = {
      M084_BogPony: { extraData: { lyingHorseCount: 2 } },
    }

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['minor:M084_BogPony'],
        })}
      />,
    )

    expect(html).toContain('played-card-readonly-animals')
    expect(html).toContain('res-icon-horse')
    expect(html).toContain('>2</span>')
    expect(html).not.toContain('played-card-reorg')
  })

  it('keeps compact panel icon values grouped with accessible labels and the animation anchor', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playerPanelSummary: {
            family: { used: 2, limit: 5 },
            rooms: { count: 2 },
            housingCapacity: { value: 2 },
            fence: { used: 17, limit: 17 },
            stable: { used: 3, limit: 4 },
          },
        })}
      />,
    )

    expect(html).toContain('data-player-resource-anchor="p1"')
    expect(html).toContain('aria-label="Family capacity: 2/5"')
    expect(html).not.toContain('aria-label="Infirmary workers:')
    expect(html).toContain('aria-label="Rooms: 2"')
    expect(html).toContain('aria-label="Housing capacity: 2"')
    expect(html).toContain('aria-label="Fence capacity: 17/17"')
    expect(html).toContain('aria-label="Stable supply: 3/4"')
    expect(html).toMatch(/res-compact-item[\s\S]*res-icon-fence-icon[\s\S]*>17\/17</)
    expect(html).toMatch(/res-compact-item[\s\S]*res-icon-barn[\s\S]*>3\/4</)
  })

  it('shows workers currently placed in the Infirmary in the compact resource panel', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(player, { infirmaryWorkerCount: 2 })} />,
    )

    expect(html).toContain('aria-label="Infirmary workers: 2"')
    expect(html).toMatch(/res-compact-item[\s\S]*res-icon-infirmary-worker[\s\S]*>2</)
  })

  it('marks highlighted farm tiles', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0 }],
          highlightedFarmTileKeys: new Set(['0-0']),
        })}
      />,
    )

    expect(html).toMatch(/farm-tile[^"]*\bevent-highlight\b/)
  })

  it('renders image layers for empty, room, and field farm tiles', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [
            { key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', isRoom: true },
            { key: 'tile-0-1', type: 'tile', tileRow: 0, tileCol: 1, tileKey: '0-1', isField: true },
            { key: 'tile-0-2', type: 'tile', tileRow: 0, tileCol: 2, tileKey: '0-2' },
          ],
        })}
      />,
    )

    expect(html).toContain('farm-node-background')
    expect(html).toContain('empty-node empty-node-')
    expect(html).toContain('meeple-roomWood')
    expect(html).toContain('meeple-field')
    expect(html).not.toContain('farm-tile-text">Wood room')
    expect(html).not.toContain('farm-tile-text">Field')
    expect(html).not.toContain('farm-tile-text">Empty')
  })

  it('renders a B85 specialStable candidate as a clickable frame at the 2x2 center post', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [
            { key: 'tile-1-1', type: 'tile', tileRow: 1, tileCol: 1 },
            { key: '4-4', type: 'post' },
          ],
          specialStableSelectableSet: new Set(['1-1']),
        })}
      />,
    )

    expect(html).toMatch(/special-stable-center-overlay[^"]*\bspecial-stable-center-candidate\b/)
    expect(html).toContain('data-special-stable-center-key="1-1"')
    expect(html).not.toMatch(/farm-tile[^"]*\bfarmhand-selectable\b/)
  })

  it('marks the selected B85 specialStable candidate overlay as selected', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [
            { key: 'tile-1-1', type: 'tile', tileRow: 1, tileCol: 1 },
            { key: '4-4', type: 'post' },
          ],
          specialStableSelectableSet: new Set(['1-1']),
          pendingSpecialStableKey: '1-1',
        })}
      />,
    )

    expect(html).toMatch(/special-stable-center-overlay[^"]*\bspecial-stable-center-selected\b/)
    expect(html).not.toMatch(/farm-tile[^"]*\bfarmhand-selected\b/)
  })

  it('renders a top-left barn icon on a built stable tile instead of the stable label', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', isStable: true }],
        })}
      />,
    )

    expect(html).toContain('stable-barn-icon')
    expect(html).toContain('res-icon-barn')
    expect(html).not.toContain('farm-tile-text">Stable</span>')
  })

  it('colors the built stable barn icon by the display player color', () => {
    const player = createPlayer('p1', 'Player B', 'blue')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', isStable: true }],
        })}
      />,
    )

    expect(html).toMatch(/stable-barn-icon[^>]*data-player-color="blue"/)
  })

  it('keeps the animal badge on a built stable tile alongside the barn icon', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', isStable: true }],
          stableDisplayMap: new Map([['0-0', { animalType: 'sheep', animalCount: 1, capacity: 1 }]]),
        })}
      />,
    )

    expect(html).toContain('stable-barn-icon')
    expect(html).toContain('pasture-info')
  })

  it('keeps the empty capacity badge on a built stable tile alongside the barn icon', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', isStable: true }],
          stableDisplayMap: new Map([['0-0', { animalType: null, animalCount: 0, capacity: 1 }]]),
        })}
      />,
    )

    expect(html).toContain('stable-barn-icon')
    expect(html).toContain('>0/1<')
  })

  it('does not render a barn icon on a buildable stable candidate tile', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', isStableSelectable: true }],
          maxStableSelections: 1,
        })}
      />,
    )

    expect(html).toMatch(/farm-tile[^"]*\bstable-selectable\b/)
    expect(html).not.toContain('stable-barn-icon')
  })

  it('marks highlighted fence edges', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'fence-h-0-0', type: 'fence-h', fenceId: 'h-0-0' }],
          highlightedFenceEdgeIds: new Set(['h-0-0']),
        })}
      />,
    )

    expect(html).toMatch(/farm-fence-h[^"]*\bevent-highlight\b/)
  })

  it('colors own fence segments by the displayed farm owner and borrowed segments by source owner', () => {
    const player = {
      ...createPlayer('p1', 'Player A', 'red'),
      fenceSegments: [
        { edge: 'H-0-0', type: 'fence' as const },
        { edge: 'V-0-0', type: 'fence' as const, source: { kind: 'borrowed' as const, ownerPlayerId: 'p2' } },
      ],
    }
    const donor = createPlayer('p2', 'Player B', 'blue')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          players: [player, donor],
          farmCells: [
            { key: 'fence-h-0-0', type: 'fence-h', fenceId: 'H-0-0' },
            { key: 'fence-v-0-0', type: 'fence-v', fenceId: 'V-0-0' },
          ],
          existingFenceSet: new Set(['H-0-0', 'V-0-0']),
        })}
      />,
    )

    expect(html).toMatch(/farm-fence-h[^>]*data-player-color="red"/)
    expect(html).toMatch(/farm-fence-v[^>]*data-player-color="blue"/)
  })

  it('renders farm fences with reference fence orientation classes and color tokens', () => {
    const player = {
      ...createPlayer('p1', 'Player A', 'red'),
      fenceSegments: [
        { edge: 'H-0-0', type: 'fence' as const },
        { edge: 'V-0-0', type: 'fence' as const, source: { kind: 'borrowed' as const, ownerPlayerId: 'p2' } },
      ],
    }
    const donor = createPlayer('p2', 'Player B', 'blue')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          players: [player, donor],
          farmCells: [
            { key: 'fence-h-0-0', type: 'fence-h', fenceId: 'H-0-0' },
            { key: 'fence-v-0-0', type: 'fence-v', fenceId: 'V-0-0' },
          ],
          existingFenceSet: new Set(['H-0-0', 'V-0-0']),
        })}
      />,
    )

    expect(html).toMatch(/farm-fence-h[^"]*\bmeeple-fence\b[^"]*\bfence-hor\b[^>]*data-color="ff0000"/)
    expect(html).toMatch(/farm-fence-v[^"]*\bmeeple-fence\b[^"]*\bfence-ver\b[^>]*data-color="72c3b1"/)
  })

  it('previews pending borrowed fence edges with the selected donor color', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    const donor = createPlayer('p2', 'Player B', 'blue')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          players: [player, donor],
          farmCells: [{ key: 'fence-h-0-0', type: 'fence-h', fenceId: 'H-0-0' }],
          pendingFenceSet: new Set(['H-0-0']),
          pendingFenceSourceMap: { 'H-0-0': 'p2' },
          fenceSelectableSet: new Set(['H-0-0']),
        })}
      />,
    )

    expect(html).toMatch(/farm-fence-h[^>]*selected[^>]*data-player-color="blue"/)
  })

  it('renders off-board sow targets in a tray below the farm grid', () => {
    const player = createPlayer('p1', 'Player A', 'red')

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: '1-1', type: 'tile', tileRow: 0, tileCol: 0 }],
          sowRemaining: { grain: 0, vegetable: 0, wood: 2, stone: 0, reed: 0 },
          extraSowTargets: [
            {
              key: '-1-68',
              tile: { row: -1, col: 68 },
              allowedCrops: ['wood'],
              sourceCard: 'E068_CherryOrchard',
            },
          ],
        })}
      />,
    )

    expect(html).toContain('extra-sow-tray')
    expect(html).toContain('Cherry Orchard')
    expect(html).toContain('-1-68-sow-choice')
  })

  it('renders sow controls on on-board extra sow targets that are not fields', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: 'tile-0-0', type: 'tile', tileRow: 0, tileCol: 0, tileKey: '0-0', sowSelectableCrops: ['grain'] }],
          sowRemaining: { grain: 1, vegetable: 0, wood: 0, stone: 0, reed: 0 },
        })}
      />,
    )

    expect(html).toContain('0-0-sow-choice')
    expect(html).not.toContain('extra-sow-tray')
  })

  it('offers reed beside grain on an ordinary field when a card allows it', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    const updateSowSelection = vi.fn()
    render(<FarmBoard {...createFarmBoardProps(player, {
      farmCells: [{ key: 'tile-0-2', type: 'tile', tileRow: 0, tileCol: 2, tileKey: '0-2', sowSelectableCrops: ['grain', 'reed'] }],
      sowRemaining: { grain: 1, vegetable: 0, wood: 0, stone: 0, reed: 1 },
    }, { updateSowSelection })} />)

    const offered = screen.getByRole('radiogroup', { name: '0-2-sow-choice' })
    expect(within(offered).getByTitle('Grain')).toBeTruthy()
    fireEvent.click(within(offered).getByTitle('Reed'))
    expect(updateSowSelection).toHaveBeenCalledWith({ row: 0, col: 2 }, 'reed')
  })

  it('sows the offered crop on an occupied field while other occupied fields stay unavailable', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    const tiles = [{ row: 0, col: 1 }, { row: 0, col: 2 }]
    player.fields = tiles.map(tile => ({ ...tile, stacks: [{ kind: 'grain', remaining: 2 }] }))
    const { farmCells } = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      selectionInteraction: null,
      farmInteraction: { farmType: 'sow', selectableFields: [{ tile: tiles[0]!, allowedCrops: ['vegetable'] }] },
    })
    const updateSowSelection = vi.fn()
    render(<FarmBoard {...createFarmBoardProps(player, {
      farmCells, sowRemaining: { grain: 1, vegetable: 1, wood: 0, stone: 0, reed: 0 },
    }, { updateSowSelection })} />)

    const offered = screen.getByRole('radiogroup', { name: '0-1-sow-choice' })
    expect(within(offered).queryByTitle('Grain')).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: '0-2-sow-choice' })).toBeNull()
    fireEvent.click(within(offered).getByTitle('Vegetable'))
    expect(updateSowSelection).toHaveBeenCalledExactlyOnceWith(tiles[0], 'vegetable')
  })

  it('shows the food that lies on a sown field', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    player.fields = [
      { row: 0, col: 4, stacks: [{ kind: 'grain', remaining: 3 }], food: 2 },
      { row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 1 }] },
    ]
    const { farmCells } = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      selectionInteraction: null,
      farmInteraction: null,
    })
    const { container } = render(<FarmBoard {...createFarmBoardProps(player, { farmCells })} />)
    expect(screen.getByLabelText('Grain 3 · Food 2').querySelector('.field-food')?.textContent).toBe('2')
    expect(screen.getByLabelText('Grain 1')).toBeTruthy()
    expect(container.querySelectorAll('.field-food')).toHaveLength(1)
  })

  it('shows fruit trees with their wood, and fruit and cider among the goods', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    player.fruitTrees = [{ row: 0, col: 4, wood: 3 }]
    Object.assign(player.resources, { fruit: 2, cider: 1 })
    const { farmCells } = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      selectionInteraction: null,
      farmInteraction: null,
    })
    const { container } = render(<FarmBoard {...createFarmBoardProps(player, { farmCells })} />)
    expect(screen.getByLabelText('Fruit tree with 3 wood').querySelector('.farm-fruit-tree-wood')?.textContent).toBe('3')
    expect(container.querySelectorAll('.farm-fruit-tree')).toHaveLength(1)
    expect(screen.getByLabelText('Fruit: 2')).toBeTruthy()
    expect(screen.getByLabelText('Cider: 1')).toBeTruthy()
  })

  it('shows a mill with its water sides and the goods on it', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    player.canals = ['H-1-4', 'V-0-4']
    player.mills = [{ row: 0, col: 4, cardId: 'Major_Irrigation_PugMill' }]
    Object.assign(player, { cardStatePresentation: { Major_Irrigation_PugMill: { counters: { food: 2, clay: 1, canal: 0 } } } })
    const { farmCells } = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      selectionInteraction: null,
      farmInteraction: null,
    })
    render(<FarmBoard {...createFarmBoardProps(player, { farmCells })} />)
    const tile = screen.getByLabelText('Pug Mill, 3 water sides, 2 Food, 1 Clay')
    expect(tile.querySelector('.farm-mill')?.getAttribute('data-mill-level')).toBe('3')
    expect(tile.querySelector('.farm-mill-level')?.textContent).toBe('3')
    expect(tile.querySelector('.farm-mill-goods')?.textContent).toBe('21')
    expect(tile.querySelector('.farm-mill')?.getAttribute('style')).toContain('/assets/irrigation/mills/W006.webp')
  })

  describe('the water on a farm', () => {
    const renderFarm = (canals: string[] | undefined, viewOverrides: Partial<FarmBoardProps['view']> = {}) => {
      const player = createPlayer('p1', 'Player 1', 'red')
      player.canals = canals
      const { farmCells, farmGridColumns, waterways } = buildFarmBoardProjection({
        displayPlayer: player,
        interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
        selectionInteraction: null,
        farmInteraction: null,
      })
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(
        <FarmBoard {...createFarmBoardProps(player, { farmCells, farmGridColumns, waterways, ...viewOverrides })} />,
      )
      const joints = [...host.querySelectorAll('.farm-canal-joint')].map(joint => ({
        bank: joint.getAttribute('data-bank'),
        open: Math.round(Number(/background-position-x:([\d.]+)%/.exec(joint.getAttribute('style') ?? '')?.[1]) * 15 / 100),
      }))
      return { columns: /grid-template-columns:([^;]+)/.exec(host.querySelector('.farm-grid')?.getAttribute('style') ?? '')?.[1], host, joints }
    }

    it('gives the river a column of double width and no farm without a river', () => {
      const land = Array.from({ length: 5 }, () => 'var(--fence) var(--tile)').join(' ')
      expect(renderFarm([]).columns).toBe(`${land} calc(var(--fence) * 2)`)
      expect(renderFarm(undefined).columns).toBe(`${land} var(--fence)`)
    })

    it('joins the canals at their posts and leads them into the river', () => {
      expect(renderFarm([]).joints).toEqual([])
      expect(renderFarm(['H-1-4', 'H-1-3', 'V-1-3']).joints).toEqual([
        { bank: null, open: 2 | 4 },
        { bank: null, open: 2 | 8 },
        { bank: 'left', open: 2 | 8 },
        { bank: null, open: 1 },
      ])
    })

    it('joins chosen canals only on the farm being edited', () => {
      const pendingCanalSet = new Set(['H-1-4'])
      expect(renderFarm([], { pendingCanalSet }).joints).toHaveLength(2)
      expect(renderFarm([], { pendingCanalSet, isInteractive: false }).joints).toEqual([])
    })

    it('lets the picture of the river run on from row to row', () => {
      const offsets = [...renderFarm([]).host.querySelectorAll('.farm-water[data-water="river"]')]
        .map(river => /background-position-y:([^;]+)/.exec(river.getAttribute('style') ?? '')?.[1])
      expect(offsets).toEqual([0, 1, 2].map(row => `calc((var(--tile) + var(--fence)) * ${-row})`))
    })
  })

  it('offers only the spaces connected to a fruit tree while trees are planted', () => {
    const player = createPlayer('p1', 'Player 1', 'red')
    const { farmCells } = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: { stateId: 'idle', allowedCommands: [], anytimeActions: [] },
      selectionInteraction: { kind: 'farm-position', minSelections: 1, maxSelections: 2, connectedTo: [],
        selectablePositions: [{ row: 0, col: 3 }, { row: 0, col: 4 }, { row: 2, col: 4 }] },
      farmInteraction: null,
    })
    const choosable = (connectedPositionSet?: ReadonlySet<string>) => {
      const { container, unmount } = render(<FarmBoard {...createFarmBoardProps(player, { farmCells, isInteractive: true, connectedPositionSet })} />)
      const keys = ['0-3', '0-4', '2-4'].filter(key =>
        container.querySelector(`[data-farm-tile-key="${key}"]`)?.classList.contains('position-selectable'))
      unmount()
      return keys
    }
    expect(choosable()).toEqual(['0-3', '0-4', '2-4'])
    expect(choosable(new Set(['0-3', '0-4']))).toEqual(['0-3', '0-4'])
  })

  it('renders a recorded held-worker overlay', () => {
    const player: PlayerState = {
      ...createPlayer('p1', 'Player A', 'red'),
      minorPlayed: ['C022_BasketChair'],
      cardStates: {
        C022_BasketChair: { counters: {}, infobox: undefined, stack: [], extraData: { heldWorkerId: '1' } },
      },
    }

    const htmlWith = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(player, { playedCards: ['minor:C022_BasketChair'] })} />,
    )
    expect(htmlWith).toContain('data-testid="played-card-held-worker-C022_BasketChair"')

    const playerNoWorker: PlayerState = {
      ...player,
      cardStates: {
        C022_BasketChair: { counters: {}, infobox: undefined, stack: [], extraData: {} },
      },
    }
    const htmlWithout = renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps(playerNoWorker, { playedCards: ['minor:C022_BasketChair'] })} />,
    )
    expect(htmlWithout).not.toContain('data-testid="played-card-held-worker-C022_BasketChair"')
  })

  it('applies palisade class to fence cells whose edge is in the palisade pending set', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    const edgeId = 'edge-test-palisade'

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [
            { key: 'fh-1', type: 'fence-h', fenceId: edgeId },
          ],
          pendingPalisadeSet: new Set([edgeId]),
          fenceSelectableSet: new Set([edgeId]),
        })}
      />,
    )

    expect(html).toMatch(/farm-fence-h[^"]*\bpalisade\b/)
    expect(html).toContain('selected')
  })

  it('renders stone sow button when allowedCrops includes stone and player has stone', () => {
    const player: PlayerState = {
      ...createPlayer('p1', 'Player A', 'red'),
      resources: { ...resources(), stone: 2 },
    }

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          farmCells: [{ key: '1-1', type: 'tile', tileRow: 0, tileCol: 0 }],
          sowRemaining: { grain: 0, vegetable: 0, wood: 0, stone: 2, reed: 0 },
          extraSowTargets: [
            {
              key: '-80-0',
              tile: { row: -80, col: 0 },
              allowedCrops: ['stone'],
              sourceCard: 'E080_RockGarden',
              groupKey: 'E080_RockGarden',
            },
          ],
        })}
      />,
    )

    expect(html).toMatch(/sow-choice-button[^<]*<span class="res-icon res-icon-stone/)
    expect(html).toContain('-80-0-sow-choice')
  })

  it('fills the current player name into a card text that names a player', () => {
    const player: PlayerState = {
      ...createPlayer('p1', '小明', 'red'),
      occupationPlayed: ['D159_ReedSeller'],
      cardStates: { D159_ReedSeller: { infoboxParts: [{ playerId: 'p2' }, { text: ': 2 <FOOD>' }] } },
    }
    const html = (name: string, text: object = {}) => renderToStaticMarkup(
      <FarmBoard {...createFarmBoardProps({ ...player, cardStates: { D159_ReedSeller: { ...player.cardStates.D159_ReedSeller, ...text } } }, {
        players: [player, createPlayer('p2', name, 'blue')], playedCards: ['occupation:D159_ReedSeller'],
      })} />,
    )
    expect(html('小红')).toContain('<div class="card-infobox">小红: 2 &lt;FOOD&gt;</div>')
    expect(html('Deleted player (seat 2)')).toContain('Deleted player (seat 2): 2 &lt;FOOD&gt;')
    expect(html('小红', { infobox: 'plain' })).toContain('<div class="card-infobox">plain</div>')
    expect(html('小红', { infobox: '' })).not.toContain('card-infobox')
  })

  it('renders 2 wood stacks on D75 card when cardFieldStacks has 2 entries', () => {
    const player: PlayerState = {
      ...createPlayer('p1', 'Player A', 'red'),
      minorPlayed: ['D075_WoodField'],
      cardStates: {
        D075_WoodField: {
          counters: {},
          infobox: undefined,
          stack: [],
          extraData: {
            cardFieldStacks: [
              { crop: 'wood', remaining: 3 },
              { crop: 'wood', remaining: 2 },
            ],
          },
        },
      },
    }

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['minor:D075_WoodField'],
        })}
      />,
    )

    const segments = html.match(/field-crop-segment/g) ?? []
    expect(segments.length).toBeGreaterThanOrEqual(2)
  })

  it('selects a D75 stack from the played card', () => {
    const player: PlayerState = {
      ...createPlayer('p1', 'Player A', 'red'),
      minorPlayed: ['D075_WoodField'],
      cardStates: {
        D075_WoodField: {
          extraData: {
            cardFieldStacks: [
              { crop: 'wood', remaining: 2 },
              { crop: 'wood', remaining: 2 },
            ],
          },
        },
      },
    }
    const interaction = {
      stateId: 'wait' as const,
      playerIndex: 0,
      request: {
        kind: 'selection' as const,
        selection: {
          kind: 'farm-position' as const,
          selectablePositions: [
            { row: -1, col: 4075, sourceCard: 'D075_WoodField', groupKey: 'D075_WoodField', cardFieldSlot: 0 },
            { row: -1, col: 4076, sourceCard: 'D075_WoodField', groupKey: 'D075_WoodField', cardFieldSlot: 1 },
          ],
          maxSelections: 1,
        },
      },
      allowedCommands: ['commitSelection' as const],
      anytimeActions: [],
    }
    const projection = buildFarmBoardProjection({
      displayPlayer: { ...player, playedCardChronology: ['minor:D075_WoodField'], cardStatePresentation: recordedPresentation(player) },
      interaction,
      selectionInteraction: interaction.request.selection,
      players: [player],
    })
    const togglePositionSelection = vi.fn()

    const { container } = render(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCardDisplays: projection.playedCardDisplays,
          pendingPositionSelections: new Set(['-1-4075']),
        }, { togglePositionSelection })}
      />,
    )

    const stack = container.querySelector('[data-card-field-position="-1-4075"]')
    expect(stack).toHaveClass('selected')
    fireEvent.click(stack!)
    expect(togglePositionSelection).toHaveBeenCalledWith(expect.objectContaining({ row: -1, col: 4075 }))
  })

  it('renders recorded C146 resource groups on the played card', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.occupationPlayed = ['C146_WorkshopAssistant']
    player.cardStates = {
      C146_WorkshopAssistant: {
        extraData: { pairs: ['WC', 'CS'] },
      },
    }

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['occupation:C146_WorkshopAssistant'],
        })}
      />,
    )

    expect(html).toContain('card-stack-pair')
    expect(html).toContain('res-icon-wood')
    expect(html).toContain('res-icon-clay')
    expect(html).toContain('res-icon-stone')
    expect(html).not.toContain('res-icon-WC')
    expect(html).not.toContain('res-icon-CS')
  })

  it('renders bonus VP counters directly on played cards', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.minorPlayed = ['B034_SpecialFood']
    player.cardStates = {
      B034_SpecialFood: {
        counters: { bonusVp: 2 },
      },
    }

    const html = renderToStaticMarkup(
      <FarmBoard
        {...createFarmBoardProps(player, {
          playedCards: ['minor:B034_SpecialFood'],
        })}
      />,
    )

    expect(html).toContain('resource-chip resource-bonusVp')
    expect(html).toContain('res-icon-bonusVp')
    expect(html).toContain('resource-chip-count">2</span>')
  })

  it('labels card-declared counters instead of showing their raw keys', () => {
    const player = createPlayer('p1', 'Player A', 'red')
    player.occupationPlayed = ['CWM023_ForestFarmer', 'CWM019_FamilyPlanner']
    player.cardStates = {
      CWM023_ForestFarmer: { counters: { uses: 3 } },
      CWM019_FamilyPlanner: { extraData: { schedule: [{ round: 8, workerId: '3' }, { round: 11, workerId: '4' }] } },
    }

    for (const locale of ['zh', 'en'] as const) {
      const html = renderToStaticMarkup(
        <FarmBoard
          {...createFarmBoardProps(player, {
            playedCards: ['occupation:CWM023_ForestFarmer', 'occupation:CWM019_FamilyPlanner'],
            locale,
          })}
        />,
      )
      expect(html).not.toContain('resources.uses')
      expect(html).not.toContain('resources.reserved')
      expect(html).toContain(t(locale, 'ui.cardCounters.uses', { count: 3 }))
      expect(html).toContain(t(locale, 'ui.cardCounters.reserved', { count: 2 }))
    }
  })

  it('marks the current turn independently of the viewed farm', () => {
    const viewed = createPlayer('p1', 'Ada', 'red')
    const turn = createPlayer('p2', 'Bea', 'blue')
    const setViewPlayerId = vi.fn()
    const { container } = render(<FarmBoard {...createFarmBoardProps(viewed, {
      players: [viewed, turn],
      currentPlayer: turn,
    }, { setViewPlayerId })} />)
    const tabs = [...container.querySelectorAll('.player-tabs-container .player-tab')]
    const ada = tabs.find(tab => tab.textContent?.includes('Ada'))
    const bea = tabs.find(tab => tab.textContent?.includes('Bea'))
    expect(ada).toHaveClass('active')
    expect(ada).not.toHaveClass('is-current-turn')
    expect(ada).toHaveAttribute('aria-pressed', 'true')
    expect(ada).not.toHaveAttribute('aria-current')
    expect(bea).toHaveClass('is-current-turn')
    expect(bea).not.toHaveClass('active')
    expect(bea).toHaveAttribute('aria-pressed', 'false')
    expect(bea).toHaveAttribute('aria-current', 'true')
    expect(bea?.querySelector('.turn-marker')).toHaveAccessibleName(t('en', 'ui.currentPlayer'))
    bea?.focus()
    expect(bea).toHaveFocus()
    fireEvent.click(bea!)
    expect(setViewPlayerId).toHaveBeenCalledWith('p2')
  })

  it('keeps the green viewed farm and the current-turn marker on the same player', () => {
    const player = createPlayer('p1', 'Ada', 'red')
    const { container } = render(<FarmBoard {...createFarmBoardProps(player)} />)
    const tab = container.querySelector('.player-tabs-container .player-tab')
    expect(tab).toHaveClass('active', 'is-current-turn')
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    expect(tab).toHaveAttribute('aria-current', 'true')
    expect(tab?.querySelector('.turn-marker')).toHaveAccessibleName(t('en', 'ui.currentPlayer'))
  })
})

const BASE_OCC_HAND = ['A102_Grocer', 'A105_BarrowPusher', 'A106_SlurrySpreader', 'A108_MushroomCollector']

describe('FarmBoard occupation-hand multi-select mode', () => {
  it('keeps a visible inactive hand read-only during another hand selection', () => {
    const player = { ...createPlayer('p3', 'Other owned farm', 'red'), occupationHand: BASE_OCC_HAND }
    const props = createFarmBoardProps(player, { activePlayerId: 'p1', isInteractive: false,
      occupationHandSelection: { kind: 'occupation-hand', selectableCards: BASE_OCC_HAND, selectedCards: [] },
    })
    const { container } = render(<FarmBoard {...props} />)
    expect(container.querySelector('[data-hand-anchor="p3"]')).toBeVisible()
    expect(container.querySelector('.hand-cards .selectable')).toBeNull()
  })
  it('displays the selection from the interaction and only toggles an eligible card', () => {
    const player = { ...createPlayer('p1', 'Ada', 'red'), occupationHand: BASE_OCC_HAND }
    const toggleOccupationCard = vi.fn()
    const props = createFarmBoardProps(player, {
      occupationHandSelection: {
        kind: 'occupation-hand', selectableCards: BASE_OCC_HAND.slice(0, 3), selectedCards: [BASE_OCC_HAND[0]],
      },
    }, { toggleOccupationCard })
    const { container } = render(<FarmBoard {...props} />)
    const card = (id: string) => container.querySelector(`[data-card-anchor="${id}"]`)!
    expect(card(BASE_OCC_HAND[0])).toHaveClass('selected', 'selectable')
    expect(card(BASE_OCC_HAND[3])).toHaveClass('unselectable')
    fireEvent.click(card(BASE_OCC_HAND[1]))
    expect(toggleOccupationCard).toHaveBeenCalledExactlyOnceWith(BASE_OCC_HAND[1])
  })
})
