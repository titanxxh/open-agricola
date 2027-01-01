import { describe, expect, it } from 'vitest'

import type { ClientInteractionState } from '../../../shared/contract/protocol/game'
import type {
  ActionSpace,
  GameState,
  FarmTilePosition,
  InteractionAnimalReorgZone,
  InteractionFarmSelection,
  PlayerState,
  Resource,
} from '../../../shared/contract/types'
import {
  buildActionBoardProjection,
  buildFarmBoardProjection,
  type FarmBoardProjectionInput,
} from '../farm-board-projection'

import type { SerializedPlayerState } from '../../../shared/session/serialization'

const resources = (overrides: Partial<Resource> = {}): Resource => ({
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
  ...overrides,
})

type TestPlayer = PlayerState & Pick<SerializedPlayerState, 'lockedFarmTileKeys' | 'cardStatePresentation' | 'playedCardChronology'>

const createPlayer = (overrides: Partial<TestPlayer> = {}): TestPlayer => ({
  lockedFarmTileKeys: [],
  cardStatePresentation: {},
  playedCardChronology: [],
  id: 'p1',
  name: 'Player 1',
  color: 'red',
  resources: resources(),
  workers: [],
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
  stats: {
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
  },
  parentCards: { mother: null, father: null },
  ...overrides,
})

const idleInteraction = (): ClientInteractionState => ({
  stateId: 'idle',
  allowedCommands: [],
  anytimeActions: [],
})

const createState = (players: PlayerState[], currentPlayerIndex = 0): GameState => ({
  players,
  currentPlayerIndex,
} as GameState)

const createAction = (id: string, nameKey = `actions.${id}.name`): ActionSpace => ({
  id,
  nameKey,
  descriptionKey: `${nameKey}.desc`,
  roundAvailable: 1,
  gainPerRound: resources(),
  canBeExecutedByPlayer: () => true,
  execute: () => ({ type: 'ok' }),
  resources: resources(),
  takenBy: [],
})

const projectedTile = (
  projection: ReturnType<typeof buildFarmBoardProjection>,
  tileKey: string,
) => {
  const cell = projection.farmCells.find((candidate) => candidate.tileKey === tileKey)
  expect(cell).toBeDefined()
  return cell!
}

type PlayerStateWithSpecialStables = PlayerState & {
  specialStables: { sourceCardId: string; position: FarmTilePosition }[]
}

describe('buildFarmBoardProjection', () => {
  it('projects farm layout cells and occupied room field stable fence sets', () => {
    const stacks = [{ kind: 'grain' as const, remaining: 2 }]
    const player = createPlayer({
      roomTiles: [{ row: 2, col: 0 }],
      fields: [{ row: 0, col: 1, stacks }],
      stableTiles: [{ row: -1, col: 0 }],
      farmyardExtensions: [{
        id: 'ext-1',
        sourceCardId: 'M050_FarmExtension',
        tiles: [{ row: -1, col: 0 }, { row: -1, col: 1 }],
      }],
      fenceSegments: [
        { edge: 'H-0-0', type: 'fence' },
        { edge: 'V--1-0', type: 'palisade' },
      ],
    })

    const projection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      selectionInteraction: null,
      players: [player],
    })

    expect(projection.farmGridColumns).toBe(11)
    expect(projection.farmCells).toHaveLength(99)
    expect(projection.farmCells).toContainEqual(expect.objectContaining({
      key: '1-1',
      type: 'tile',
      tileRow: -1,
      tileCol: 0,
      fenceId: undefined,
    }))
    expect(projection.farmCells).toContainEqual(expect.objectContaining({
      key: '0-1',
      type: 'fence-h',
      tileRow: undefined,
      tileCol: undefined,
      fenceId: 'H--1-0',
    }))
    expect(projection.roomPositions).toEqual(new Set(['2-0']))
    expect(projection.fieldMap.get('0-1')).toEqual({ stacks })
    expect(projection.stablePositions).toEqual(new Set(['-1-0']))
    expect(projection.existingFenceSet).toEqual(new Set(['H-0-0', 'V--1-0']))
  })

  it('expands layout to include active farm-position selection candidates', () => {
    const player = createPlayer()
    const interaction: ClientInteractionState = {
      stateId: 'wait',
      playerIndex: 0,
      request: {
        kind: 'selection',
        selection: {
          kind: 'farm-position',
          selectablePositions: [{ row: -2, col: 5 }],
          maxSelections: 1,
        },
      },
      allowedCommands: ['commitSelection'],
      anytimeActions: [],
    }

    const projection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction,
      selectionInteraction: interaction.request.selection,
      players: [player],
    })

    expect(projection.farmGridColumns).toBe(13)
    expect(projection.farmCells).toContainEqual(expect.objectContaining({
      key: '1-11',
      type: 'tile',
      tileRow: -2,
      tileCol: 5,
      fenceId: undefined,
    }))
  })

  it('does not expand layout for another player farm-position selection', () => {
    const activePlayer = createPlayer({ id: 'p1' })
    const displayPlayer = createPlayer({ id: 'p2' })
    const interaction: ClientInteractionState = {
      stateId: 'wait',
      playerIndex: 0,
      request: {
        kind: 'selection',
        selection: {
          kind: 'farm-position',
          selectablePositions: [{ row: -2, col: 5 }],
          maxSelections: 1,
        },
      },
      allowedCommands: ['commitSelection'],
      anytimeActions: [],
    }

    const projection = buildFarmBoardProjection({
      displayPlayer,
      interaction,
      selectionInteraction: interaction.request.selection,
      players: [activePlayer, displayPlayer],
    })

    expect(projection.farmGridColumns).toBe(11)
    expect(projection.farmCells).not.toContainEqual({
      key: '1-11',
      type: 'tile',
      tileRow: -2,
      tileCol: 5,
      fenceId: undefined,
    })
  })

  it.each([false, true])('projects card-field selection without expanding the farm, with buried crops: %s', (buried) => {
    const player = createPlayer({
      minorPlayed: ['D075_WoodField'],
      playedCardChronology: ['minor:D075_WoodField'],
      cardStatePresentation: {
        D075_WoodField: { cropLayers: buried ? [
          { stack: { kind: 'vegetable', remaining: 1 }, slotIndex: 1, top: false },
          { stack: { kind: 'wood', remaining: 2 }, slotIndex: 1, top: true },
        ] : [
          { stack: { kind: 'wood', remaining: 2 }, slotIndex: 0, top: true },
          { stack: { kind: 'wood', remaining: 2 }, slotIndex: 1, top: true },
        ] },
      },
    })
    const interaction: ClientInteractionState = {
      stateId: 'wait',
      playerIndex: 0,
      request: {
        kind: 'selection',
        selection: {
          kind: 'farm-position',
          selectablePositions: [
            { row: -1, col: 4075, sourceCard: 'D075_WoodField', groupKey: 'D075_WoodField', cardFieldSlot: 0 },
            { row: -1, col: 4076, sourceCard: 'D075_WoodField', groupKey: 'D075_WoodField', cardFieldSlot: 1 },
          ],
          maxSelections: 1,
        },
      },
      allowedCommands: ['commitSelection'],
      anytimeActions: [],
    }

    const projection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction,
      selectionInteraction: interaction.request.selection,
      players: [player],
    })

    expect(projection.farmGridColumns).toBe(11)
    expect(projection.playedCardDisplays[0]?.cardStacks).toEqual(buried ? [
      { kind: 'vegetable', remaining: 1 }, { kind: 'wood', remaining: 2 },
    ] : [{ kind: 'wood', remaining: 2 }, { kind: 'wood', remaining: 2 }])
    expect(projection.playedCardDisplays[0]?.cardStackSelectionTiles).toEqual([
      buried ? null : expect.objectContaining({ row: -1, col: 4075 }),
      expect.objectContaining({ row: -1, col: 4076 }),
    ])
  })

  it('does not offer a second new room on the other side of a canal', () => {
    const selectableRooms = (canals: string[], pendingRoomTiles: FarmTilePosition[]) => {
      const player = createPlayer({ roomTiles: [{ row: 1, col: 0 }, { row: 2, col: 0 }], canals })
      return buildFarmBoardProjection({
        displayPlayer: player,
        interaction: idleInteraction(),
        selectionInteraction: null,
        players: [player],
        farmInteraction: {
          farmType: 'room',
          selectableTiles: [{ row: 0, col: 1 }, { row: 1, col: 1 }, { row: 2, col: 1 }],
          maxSelections: 2,
        },
        pendingRoomTiles,
      }).roomSelectableSet
    }
    const canals = ['H-2-4', 'H-2-3', 'H-2-2', 'H-2-1']
    expect(selectableRooms(canals, [])).toEqual(new Set(['1-1', '2-1']))
    expect(selectableRooms(canals, [{ row: 1, col: 1 }])).toEqual(new Set(['0-1', '1-1']))
    expect(selectableRooms([], [{ row: 1, col: 1 }])).toEqual(new Set(['0-1', '1-1', '2-1']))
  })

  it('only hides replaceable fences on the farm being rebuilt', () => {
    const player = createPlayer({ fenceSegments: [
      { edge: 'H-0-0', type: 'fence' },
      { edge: 'V--1-0', type: 'palisade' },
    ] })
    const other = createPlayer({ id: 'other', fenceSegments: player.fenceSegments })
    const shown = (displayPlayer: TestPlayer) => buildFarmBoardProjection({
      displayPlayer,
      interaction: { stateId: 'wait', playerIndex: 0 } as ClientInteractionState,
      selectionInteraction: null,
      players: [player, other],
      farmInteraction: {
        farmType: 'fence',
        selectableEdges: ['H-0-0'],
        purchasePreview: { cardId: 'C001_Overhaul', ordinaryOnly: true },
      },
    }).existingFenceSet
    expect(shown(player)).toEqual(new Set(['V--1-0']))
    expect(shown(other)).toEqual(new Set(['H-0-0', 'V--1-0']))
  })

  it('hides canals that a card has taken away while they are laid again', () => {
    const player = createPlayer({ canals: ['H-1-4', 'H-1-3'] })
    const other = createPlayer({ id: 'other', canals: ['H-1-4', 'H-1-3'] })
    const shown = (removedEdges?: string[], displayPlayer = player) => [...buildFarmBoardProjection({
      displayPlayer,
      interaction: { stateId: 'wait', playerIndex: 0 } as ClientInteractionState,
      selectionInteraction: null,
      players: [player, other],
      farmInteraction: { farmType: 'canal', step: removedEdges ? 'replace' : 'remove', selectableEdges: [], maxSelections: 1, removedEdges },
    }).waterways].filter(([, kind]) => kind === 'canal').map(([edge]) => edge)
    expect(shown()).toEqual(['H-1-4', 'H-1-3'])
    expect(shown(['H-1-3'])).toEqual(['H-1-4'])
    expect(shown(['H-1-3'], other)).toEqual(['H-1-4', 'H-1-3'])
  })

  it('projects farm board selection display props', () => {
    const player: PlayerStateWithSpecialStables = {
      ...createPlayer({
        roomTiles: [{ row: 0, col: 0 }],
      }),
      specialStables: [{ sourceCardId: 'B085_FarmHand', position: { row: 2, col: 2 } }],
    }
    const buildSelectionProjection = (
      farmInteraction: InteractionFarmSelection | null,
      extras: Partial<FarmBoardProjectionInput> = {},
    ) => buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      selectionInteraction: null,
      players: [player],
      farmInteraction,
      ...extras,
    })

    const roomProjection = buildSelectionProjection(
      {
        farmType: 'room',
        selectableTiles: [{ row: 0, col: 1 }, { row: 1, col: 1 }, { row: 2, col: 2 }],
        maxSelections: 2,
      },
      { pendingRoomTiles: [{ row: 1, col: 1 }] },
    )
    expect(roomProjection.pendingRoomSet).toEqual(new Set(['1-1']))
    expect(roomProjection.roomSelectableSet).toEqual(new Set(['0-1', '1-1']))

    const stableProjection = buildSelectionProjection(
      {
        farmType: 'stable',
        selectableTiles: [{ row: 0, col: 1 }, { row: 2, col: 2 }],
        maxSelections: 1,
        specialStablePositions: [{ row: 2, col: 2 }],
      },
      {
        pendingStableTiles: [{ row: 0, col: 1 }],
        pendingSpecialStable: { row: 2, col: 2 },
      },
    )
    expect(stableProjection.pendingStableSet).toEqual(new Set(['0-1']))
    expect(stableProjection.stableSelectableSet).toEqual(new Set(['0-1', '2-2']))
    expect(stableProjection.specialStableSelectableSet).toEqual(new Set(['2-2']))
    expect(stableProjection.pendingSpecialStableKey).toBe('2-2')
    expect(stableProjection.builtSpecialStableKeys).toEqual(new Set(['2-2']))

    const fenceProjection = buildSelectionProjection({
      farmType: 'fence',
      selectableEdges: ['H-0-0', 'V-0-1'],
    })
    expect(fenceProjection.fenceSelectableSet).toEqual(new Set(['H-0-0', 'V-0-1']))

    const positionProjection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      selectionInteraction: {
        kind: 'farm-position',
        selectablePositions: [{ row: -1, col: 0 }, { row: 2, col: 4 }],
        maxSelections: 2,
      },
      players: [player],
    })
    expect(positionProjection.positionSelectableSet).toEqual(new Set(['-1-0', '2-4']))

    const sowProjection = buildSelectionProjection({
      farmType: 'sow',
      selectableFields: [
        { tile: { row: 0, col: 1 }, allowedCrops: ['grain'] },
        {
          tile: { row: 3, col: 0 },
          allowedCrops: ['wood'],
          sourceCard: 'B108_Forester',
          groupKey: 'forest',
        },
      ],
    })
    expect(sowProjection.sowSelectableMap).toEqual(new Map([['0-1', ['grain']]]))
    expect(sowProjection.extraSowTargets).toEqual([
      {
        key: '3-0',
        tile: { row: 3, col: 0 },
        allowedCrops: ['wood'],
        sourceCard: 'B108_Forester',
        groupKey: 'forest',
      },
    ])
  })

  it('draws crops a card holds on a pasture space without turning the space into a field tile', () => {
    const stacks = [{ kind: 'vegetable' as const, remaining: 1 }, { kind: 'grain' as const, remaining: 2 }]
    const player = createPlayer({
      fields: [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 1 }] }],
      pastures: [{ id: 'love', tiles: [{ row: 2, col: 2 }], animalType: null, animalCount: 0 }],
      cardStatePresentation: { HolderCard: { farmyardCrops: [{ row: 2, col: 2, stacks, food: 2 }] } },
    })
    const projection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      selectionInteraction: null,
      players: [player],
    })
    expect(projectedTile(projection, '2-2')).toMatchObject({ isField: false, fieldInfo: { stacks, food: 2 } })
    expect(projectedTile(projection, '0-1')).toMatchObject({ isField: true, fieldInfo: { stacks: [{ kind: 'grain', remaining: 1 }] } })
    expect(projection.fieldMap.has('2-2')).toBe(false)
  })

  it('draws the crop of a non-field crop space on that space without making it a field tile', () => {
    const crop = { kind: 'vegetable' as const, remaining: 2 }
    const player = createPlayer({
      farmyardSpaceStates: [
        { spaceKey: '1-3', sourceCardId: 'NoTillCard', kind: 'non-field-crop-space', crop },
        { spaceKey: '1-4', sourceCardId: 'BlockCard', kind: 'blocked-farmyard-space', blocksPlacement: true },
      ],
    })
    const projection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      selectionInteraction: null,
      players: [player],
    })
    expect(projectedTile(projection, '1-3')).toMatchObject({ isField: false, fieldInfo: { stacks: [crop] } })
    expect(projectedTile(projection, '1-4')).toMatchObject({ isField: false })
    expect(projectedTile(projection, '1-4')?.fieldInfo).toBeUndefined()
  })

  it('projects render-ready tile cells for farm board rendering', () => {
    const stacks = [{ kind: 'grain' as const, remaining: 2 }]
    const player = createPlayer({
      roomTiles: [{ row: 0, col: 0 }],
      fields: [{ row: 0, col: 1, stacks }],
      stableTiles: [{ row: 1, col: 0 }],
      farmTerrain: [{ row: 1, col: 1, kind: 'forest' }],
      lockedFarmTileKeys: ['1-1'],
      farmyardSpaceStates: [{
        spaceKey: '1-1',
        sourceCardId: 'LockCard',
        kind: 'blocked-farmyard-space',
        blocksPlacement: true,
      }],
      cardStatePresentation: {
        MarkerCard: { farmTerrainMarkers: [{ row: 1, col: 1, kind: 'person', workerId: 'worker-1' }] },
      },
    })

    const roomProjection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      farmInteraction: {
        farmType: 'room',
        selectableTiles: [{ row: 0, col: 1 }],
        maxSelections: 1,
      },
      selectionInteraction: {
        kind: 'farm-position',
        selectablePositions: [{ row: 1, col: 1 }],
        maxSelections: 1,
      },
      players: [player],
      pendingRoomTiles: [{ row: 0, col: 1 }],
    })

    expect(projectedTile(roomProjection, '0-0')).toMatchObject({
      tileKey: '0-0',
      isRoom: true,
      isField: false,
      isStable: false,
    })
    expect(projectedTile(roomProjection, '0-1')).toMatchObject({
      tileKey: '0-1',
      isField: true,
      fieldInfo: { stacks },
      isPendingRoom: true,
      isRoomSelectable: true,
    })
    expect(projectedTile(roomProjection, '1-0')).toMatchObject({
      tileKey: '1-0',
      isStable: true,
    })
    expect(projectedTile(roomProjection, '1-1')).toMatchObject({
      tileKey: '1-1',
      terrain: { row: 1, col: 1, kind: 'forest' },
      terrainMarkers: [{ row: 1, col: 1, kind: 'person', workerId: 'worker-1', sourceCard: 'MarkerCard' }],
      isPositionSelectable: true,
      isLocked: true,
    })

    const sowProjection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      farmInteraction: {
        farmType: 'sow',
        selectableFields: [{ tile: { row: 0, col: 1 }, allowedCrops: ['grain', 'vegetable'] }],
      },
      selectionInteraction: null,
      players: [player],
    })

    expect(projectedTile(sowProjection, '0-1')).toMatchObject({
      sowSelectableCrops: ['grain', 'vegetable'],
    })

    const stableProjection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      farmInteraction: {
        farmType: 'stable',
        selectableTiles: [{ row: 1, col: 0 }, { row: 2, col: 2 }],
        maxSelections: 1,
      },
      selectionInteraction: null,
      players: [player],
      pendingStableTiles: [{ row: 1, col: 0 }],
    })

    expect(projectedTile(stableProjection, '1-0')).toMatchObject({
      isPendingStable: true,
      isStableSelectable: true,
    })
    expect(projectedTile(stableProjection, '2-2')).toMatchObject({
      isPendingStable: false,
      isStableSelectable: false,
    })
  })

  it('projects animal displays for farm board props', () => {
    const displayPlayer = createPlayer({
      resources: resources({ sheep: 4, boar: 2, cattle: 1, horse: 1 }),
      pastures: [{
        id: 'pasture-1',
        tiles: [{ row: 0, col: 0 }, { row: 0, col: 1 }],
        animalType: 'sheep',
        animalCount: 2,
      }],
      houseAnimals: { '2-0': 'boar' },
      stableTiles: [{ row: 1, col: 0 }],
      stableAnimals: { '1-0': { animalType: 'cattle', animalCount: 1 } },
    })
    const owner = createPlayer({
      id: 'owner',
      name: 'Owner',
      occupationPlayed: ['O001_Test'],
      playedCardChronology: ['occupation:O001_Test'],
    })
    const zones: InteractionAnimalReorgZone[] = [
      {
        id: 'pasture-1',
        zoneType: 'pasture',
        animalType: 'cattle',
        animalCount: 1,
        capacity: 5,
      },
      {
        id: 'house:2-0',
        farmPosition: { row: 2, col: 0 },
        zoneType: 'house',
        animalType: 'sheep',
        animalCount: 1,
        capacity: 1,
      },
      {
        id: 'stable:1-0',
        zoneType: 'stable',
        animalType: 'boar',
        animalCount: 1,
        capacity: 1,
      },
      {
        id: 'card:CARD1',
        zoneType: 'card',
        cardId: 'CARD1',
        animalType: 'horse',
        animalCount: 1,
        capacity: 2,
      },
      {
        id: 'card:FARMCARD',
        zoneType: 'card',
        cardId: 'FARMCARD',
        animalType: 'sheep',
        animalCount: 2,
        capacity: 3,
        farmPosition: { row: 2, col: 1 },
      },
      {
        id: 'card:O001_Test:owner:owner:animalOwner:p1',
        zoneType: 'card',
        cardId: 'O001_Test',
        ownerPlayerId: 'owner',
        animalOwnerPlayerId: 'p1',
        displayOwnerName: 'Owner',
        displaySource: 'borrowed-played-card',
        animalType: 'boar',
        animalCount: 1,
        capacity: 2,
      },
    ]

    const projection = buildFarmBoardProjection({
      displayPlayer,
      interaction: idleInteraction(),
      selectionInteraction: null,
      players: [displayPlayer, owner],
      state: createState([displayPlayer, owner]),
      pastureCapacities: { p1: { 'pasture-1': 5 } },
      animalReorg: { zones, confirmDiscard: false },
      pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
    })

    expect(projection.pastureTiles).toEqual(new Map([
      ['0-0', { pastureId: 'pasture-1', isCorner: false }],
      ['0-1', { pastureId: 'pasture-1', isCorner: true }],
    ]))
    expect(projection.pastureDisplayMap.get('pasture-1')).toEqual({
      animalType: 'cattle',
      animalCount: 1,
    })
    expect(projection.pastureCapacityMap).toEqual(new Map([['pasture-1', 5]]))
    expect(projection.houseDisplayMap.get('2-0')).toEqual({ animalType: 'sheep', animalCount: 1 })
    expect(projection.stableDisplayMap.get('1-0')).toEqual({ animalType: 'boar', animalCount: 1, capacity: 1 })
    expect(projection.cardDisplayMap.get('CARD1')).toMatchObject({
      animalType: 'horse',
      animalCount: 1,
      capacity: 2,
      zoneId: 'card:CARD1',
      isReorgDraft: true,
    })
    expect(projection.farmCardDisplayMap.get('2-1')).toMatchObject([{
      animalType: 'sheep',
      animalCount: 2,
      capacity: 3,
      zoneId: 'card:FARMCARD',
      isReorgDraft: true,
    }])
    expect(projection.borrowedPlayedCardDisplays).toEqual([
      expect.objectContaining({
        cardId: 'O001_Test',
        cardType: 'occupation',
        displayOwnerName: 'Owner',
        animalType: 'boar',
        animalCount: 1,
        isReorgDraft: true,
      }),
    ])
    expect(projection.reorgRemaining).toEqual({
      sheep: 1,
      boar: 0,
      cattle: 0,
      horse: 0,
    })
  })

  it('projects display-ready card state for farm board rendering', () => {
    const player = createPlayer({
      parentCards: { mother: 'PR01', father: 'PS01' },
      minorPlayed: ['M084_BogPony', 'C146_WorkshopAssistant'],
      occupationPlayed: ['C022_BasketChair'],
      playedCardChronology: ['occupation:C022_BasketChair', 'minor:M084_BogPony', 'minor:C146_WorkshopAssistant'],
      cardStates: { C146_WorkshopAssistant: { extraData: { sentinel: 'INTERNAL_ONLY' } } },
      cardStatePresentation: {
        PR01: { infobox: 'Mother ready' },
        PS01: { infobox: 'Father tier 2', completedTier: 2 },
        M084_BogPony: { animalMarkers: [{ animal: 'horse', count: 2, pose: 'lying' }] },
        C146_WorkshopAssistant: {
          counters: { bonusVp: 1, wood: 2 },
          resourceGroups: [{ wood: 1, clay: 1 }],
          stack: ['reed'],
          resourceStats: { used: 1, saved: { wood: 2 }, gained: {}, paid: {}, receivedPayment: {}, paidToOthers: {} },
          cropLayers: [{ stack: { kind: 'grain', remaining: 2 } }],
        },
        C022_BasketChair: { stack: ['food'], heldWorkerId: 'worker-1' },
        MarkerCard: {
          farmTerrainMarkers: [{ row: 1, col: 2, kind: 'person', workerId: 'worker-2' }],
          publicCardMarkers: [{ id: 'm1', label: '+1', sourceCardId: 'MarkerCard' }],
        },
      },
    })

    const projection = buildFarmBoardProjection({
      displayPlayer: player,
      interaction: idleInteraction(),
      selectionInteraction: null,
      players: [player],
    })

    expect(projection.parentCardDisplays).toEqual([
      { id: 'PR01', infobox: 'Mother ready', completedTier: undefined },
      { id: 'PS01', infobox: 'Father tier 2', completedTier: 2 },
    ])
    expect(projection.playedCardDisplays.map((card) => card.rawId)).toEqual([
      'C022_BasketChair',
      'M084_BogPony',
      'C146_WorkshopAssistant',
    ])
    expect(projection.playedCardDisplays.find((card) => card.rawId === 'M084_BogPony')?.animalMarkers).toEqual([{ animal: 'horse', count: 2, pose: 'lying' }])
    expect(projection.playedCardDisplays.find((card) => card.rawId === 'C146_WorkshopAssistant')).toMatchObject({
      displayCounters: { bonusVp: 1, wood: 2 },
      resourceStats: { used: 1, saved: { wood: 2 } },
      stack: ['reed'],
      resourceGroups: [{ wood: 1, clay: 1 }],
      cardStacks: [{ kind: 'grain', remaining: 2 }],
    })
    expect(projection.playedCardDisplays.find((card) => card.rawId === 'C022_BasketChair')?.heldWorkerId).toBe('worker-1')
    expect(projection.farmTerrainMarkerMap.get('1-2')).toEqual([
      { row: 1, col: 2, kind: 'person', workerId: 'worker-2', sourceCard: 'MarkerCard' },
    ])
    expect(projection.publicCardMarkers).toEqual([
      { id: 'm1', label: '+1', sourceCardId: 'MarkerCard', cardId: 'MarkerCard' },
    ])
  })

  it('projects display-ready action board decorations', () => {
    const player = createPlayer({
      id: 'p1',
      name: 'Alice',
      color: 'blue',
      cardStatePresentation: {
        E148_Lazybones: { reservedActionSpaces: ['forest'] },
        A177_Middleman: {
          actionSpaceAttachments: [{ spaceId: 'copse-56', resources: { stone: 1, food: 1 } }],
        },
      },
    })
    const actions = [createAction('grain-seeds'), createAction('forest')]
    const projection = buildActionBoardProjection({
      locale: 'en',
      players: [player],
      baseActions: actions,
      roundSlots: [{ round: 1, action: createAction('round-1') }],
      currentRound: 1,
    })

    expect(projection.actionSpaceReservations.get('forest')).toEqual([{
      id: 'p1',
      name: 'Alice',
      color: 'blue',
      sourceCardId: 'E148_Lazybones',
    }])
    expect(projection.actionSpaceAttachments.get('copse-56')).toEqual([
      { id: 'p1', name: 'Alice', color: 'blue', resource: 'stone', amount: 1 },
      { id: 'p1', name: 'Alice', color: 'blue', resource: 'food', amount: 1 },
    ])
    expect(projection.leftActionNames.get('forest')).toBe('Grain Seeds')
  })

  it('projects board markers with their owner and source card and accepts snapshots without them', () => {
    const marker = { anchor: { kind: 'harvest' as const, round: 4 }, resources: { wood: 1 } }
    const project = (cardStatePresentation: PlayerState['cardStatePresentation']) => buildActionBoardProjection({
      locale: 'en', players: [createPlayer({ id: 'p1', name: 'Alice', color: 'blue', cardStatePresentation })],
      baseActions: [], roundSlots: [], currentRound: 1,
    }).boardMarkers
    expect(project({ H082_WorkOnDemand: { boardMarkers: [marker] } }))
      .toEqual([{ id: 'p1', name: 'Alice', color: 'blue', sourceCardId: 'H082_WorkOnDemand', ...marker }])
    expect(project({ H082_WorkOnDemand: {} })).toEqual([])
    expect(project(undefined)).toEqual([])
  })
})
