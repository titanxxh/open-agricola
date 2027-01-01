import { describe, expect, it } from 'vitest'
import type { GameState, PlayerState, Resource } from '../../../shared/contract/types'
import type { AnimalReorgState, PendingAnimalReorg } from '../../types/ui'
import {
  applyAnimalReorgToPlayer,
  buildBorrowedPlayedCardDisplays,
  buildCardDisplayMap,
  buildFarmCardDisplayMap,
  buildPastureDisplayMap,
  buildPostReorgPlan,
  buildPendingChoiceFromReorgProgress,
  computeReorgAvailableAnimals,
  buildReorgEngineProgressPlan,
  buildStableDisplayMap,
  hasUnassignedAnimals,
  shouldShowAnimalDiscardPrompt,
  wouldExceedZoneOccupancyLimit,
} from '../hooks/use-animal-reorg-flow'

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

const player = (): PlayerState => ({
  id: 'p1',
  name: 'p1',
  color: 'red',
  resources: resources(),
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
  pastures: [
    {
      id: 'pasture-1',
      size: 1,
      tiles: [],
      stables: 0,
      animalType: null,
      animalCount: 0,
    },
    {
      id: 'pasture-2',
      size: 1,
      tiles: [],
      stables: 0,
      animalType: 'sheep',
      animalCount: 2,
    },
  ],
  fenceSegments: [],
  majorEffects: { wellRounds: 0 },
  startPlayer: false,
})

const animalReorgState = (): AnimalReorgState => ({
  confirmDiscard: false,
  zones: [
    { id: 'pasture-1', zoneType: 'pasture', animalType: 'boar', animalCount: 4, capacity: 4 },
    { id: 'pasture-2', zoneType: 'pasture', animalType: null, animalCount: 0, capacity: 4 },
    { id: 'house:1-0', zoneType: 'house', animalType: 'sheep', animalCount: 3, capacity: 1 },
    { id: 'stable:1-1', zoneType: 'stable', animalType: 'cattle', animalCount: 1, capacity: 1 },
    { id: 'card:C148_MudWallower', zoneType: 'card', animalType: 'boar', animalCount: 1, capacity: 1, cardId: 'C148_MudWallower' },
  ],
})

const gameState = (): GameState => ({
  round: 1,
  currentPlayerIndex: 0,
  players: [player(), { ...player(), id: 'p2', name: 'p2', resources: { ...resources(), sheep: 1 } }],
  actionSpaces: [
    {
      id: 'forest',
      nameKey: 'actions.forest.name',
      descriptionKey: 'actions.forest.description',
      roundAvailable: 1,
      gainPerRound: {},
      canBeExecutedByPlayer: () => true,
      execute: () => ({ type: 'ok' }),
      resources: resources(),
      takenBy: [],
    },
  ],
  log: [],
  roundActionOrder: Array.from({ length: 14 }).map(() => null),
  gameSeed: 1,
  availableMajorImprovements: [],
  futureMeeples: [],
  pendingFutureMeeples: [],
  gameOver: false,
})

describe('use-animal-reorg-flow helpers', () => {
  it('applies animal assignments with pasture capacity clamp', () => {
    const target = player()
    applyAnimalReorgToPlayer({
      player: target,
      animalReorg: animalReorgState(),
      totals: { sheep: 1, boar: 3, cattle: 1 },
      getPastureCapacity: (pasture) => (pasture.id === 'pasture-1' ? 2 : 1),
    })
    expect(target.pastures[0].animalType).toBe('boar')
    expect(target.pastures[0].animalCount).toBe(2)
    expect(target.pastures[1].animalType).toBeNull()
    expect(target.pastures[1].animalCount).toBe(0)
  })

  it('writes back and displays two species in a pasture the server lets mix', () => {
    const target = player()
    const reorg = animalReorgState()
    reorg.zones = reorg.zones.map((zone) => zone.id === 'pasture-1'
      ? { ...zone, animalType: null, animalCount: 3, animalCounts: { sheep: 1, boar: 2 }, allowedAnimalType: null, maxAnimalTypes: 2 }
      : zone)
    applyAnimalReorgToPlayer({ player: target, animalReorg: reorg, totals: { sheep: 1, boar: 2, cattle: 0 }, getPastureCapacity: () => 4 })
    expect(target.pastures[0]).toMatchObject({ animalType: null, animalCount: 3, animalCounts: { sheep: 1, boar: 2 } })
    expect(buildPastureDisplayMap(target, null).get('pasture-1')).toEqual({ animalType: null, animalCount: 3, animalCounts: { sheep: 1, boar: 2 } })
    expect(buildPastureDisplayMap(target, reorg).get('pasture-1')).toEqual({
      animalType: null, animalCount: 3, animalCounts: { sheep: 1, boar: 2 }, allowedAnimalType: null, maxAnimalTypes: 2,
    })
  })

  it('writes back house, stable and resource totals', () => {
    const target = player()
    applyAnimalReorgToPlayer({
      player: target,
      animalReorg: animalReorgState(),
      totals: { sheep: 5, boar: 2, cattle: 4 },
      getPastureCapacity: () => 2,
    })
    expect((Object.values(target.houseAnimals)[0] ?? null)).toBe('sheep')
    expect(Object.values(target.houseAnimals).length).toBe(1)
    expect(target.stableAnimals['1-1']).toEqual({ animalType: 'cattle', animalCount: 1 })
    expect(target.resources.sheep).toBe(5)
    expect(target.resources.boar).toBe(2)
    expect(target.resources.cattle).toBe(4)
  })

  it('keeps M084 lying horses available to ordinary reorg zones', () => {
    const target = player()
    target.resources.horse = 2
    target.cardStates = {
      M084_BogPony: { extraData: { lyingHorseCount: 1 } },
    }

    expect(computeReorgAvailableAnimals(target)).toMatchObject({ horse: 2 })
  })

  it('builds pasture display from reorg draft zones while reorganizing', () => {
    const display = buildPastureDisplayMap(player(), animalReorgState())
    expect(display.get('pasture-1')).toEqual({ animalType: 'boar', animalCount: 4 })
    expect(display.get('pasture-2')).toEqual({ animalType: null, animalCount: 0 })
  })

  it('builds stable display from reorg draft zones while reorganizing', () => {
    const display = buildStableDisplayMap(player(), animalReorgState())
    expect(display.get('1-1')).toEqual({ animalType: 'cattle', animalCount: 1, capacity: 1 })
  })

  it('builds empty stable display from stable tiles', () => {
    const target = player()
    target.stableTiles = [{ row: 0, col: 0 }]
    target.stableAnimals = {}
    const display = buildStableDisplayMap({ ...target, stableAnimalZones: [{ id: 'stable:0-0', zoneType: 'stable', animalType: null, animalCount: 0, capacity: 1 }] }, null)
    expect(display.get('0-0')).toEqual({ animalType: null, animalCount: 0, capacity: 1 })
  })

  it('keeps the places a stable reserves for one species outside reorganizing', () => {
    const display = buildStableDisplayMap({ ...player(), stableAnimalZones: [
      { id: 'stable:0-0', zoneType: 'stable', animalType: 'sheep', animalCount: 2, capacity: 1, reservedCapacity: { sheep: 1 } },
    ] }, null)
    expect(display.get('0-0')).toEqual({ animalType: 'sheep', animalCount: 2, capacity: 1, reservedCapacity: { sheep: 1 } })
  })

  it('builds card display from reorg draft zones while reorganizing', () => {
    const display = buildCardDisplayMap(null, animalReorgState())
    expect(display.get('C148_MudWallower')).toEqual({
      animalType: 'boar',
      animalCount: 1,
      capacity: 1,
      zoneId: 'card:C148_MudWallower',
      isReorgDraft: true,
    })
  })

  it('builds owned played-card animal zones outside reorg', () => {
    const owner = player()
    ;(owner as PlayerState & { playedCardAnimalZones: AnimalReorgState['zones'] })
      .playedCardAnimalZones = [
        {
          id: 'card:M033_NightPasture:owner:p1:animalOwner:p1',
          zoneType: 'card',
          cardId: 'M033_NightPasture',
          ownerPlayerId: 'p1',
          animalOwnerPlayerId: 'p1',
          displaySource: 'played-card',
          animalType: null,
          animalCount: 0,
          capacity: 3,
        },
      ]

    const display = buildCardDisplayMap(owner, null)

    expect(display.get('M033_NightPasture')).toEqual({
      animalType: null,
      animalCount: 0,
      capacity: 3,
      zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p1',
      isReorgDraft: false,
    })
  })

  it('keeps borrowed played-card draft zones out of the owned card display map', () => {
    const reorg = animalReorgState()
    reorg.zones.push(
      {
        id: 'card:M033_NightPasture',
        zoneType: 'card',
        cardId: 'M033_NightPasture',
        animalType: 'sheep',
        animalCount: 3,
        capacity: 3,
      },
      {
        id: 'card:M033_NightPasture:owner:p3:animalOwner:p1',
        zoneType: 'card',
        cardId: 'M033_NightPasture',
        ownerPlayerId: 'p3',
        animalOwnerPlayerId: 'p1',
        displaySource: 'borrowed-played-card',
        animalType: 'sheep',
        animalCount: 1,
        capacity: 1,
      },
    )

    const display = buildCardDisplayMap(null, reorg)

    expect(display.get('M033_NightPasture')).toEqual({
      animalType: 'sheep',
      animalCount: 3,
      capacity: 3,
      zoneId: 'card:M033_NightPasture',
      isReorgDraft: true,
    })
  })

  it('builds borrowed played-card animal zones from other players cards outside reorg', () => {
    const state = gameState()
    const owner = state.players[0]!
    const viewer = state.players[1]!
    owner.name = 'Owner'
    owner.minorPlayed = ['M033_NightPasture']
    ;(viewer as PlayerState & { borrowedPlayedCardAnimalZones: AnimalReorgState['zones'] })
      .borrowedPlayedCardAnimalZones = [
        {
          id: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
          zoneType: 'card',
          cardId: 'M033_NightPasture',
          ownerPlayerId: 'p1',
          animalOwnerPlayerId: 'p2',
          displayOwnerName: 'Owner',
          displaySource: 'borrowed-played-card',
          animalType: null,
          animalCount: 0,
          capacity: 1,
        },
      ]

    const display = buildBorrowedPlayedCardDisplays(state, viewer, null)

    expect(display).toEqual([
      {
        animalType: null,
        animalCount: 0,
        capacity: 1,
        zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
        cardId: 'M033_NightPasture',
        cardType: 'minor',
        ownerPlayerId: 'p1',
        animalOwnerPlayerId: 'p2',
        displayOwnerName: 'Owner',
        displaySource: 'borrowed-played-card',
        isReorgDraft: false,
      },
    ])
  })

  it('overlays borrowed played-card animal zones with active reorg draft state', () => {
    const state = gameState()
    const owner = state.players[0]!
    const viewer = state.players[1]!
    owner.name = 'Owner'
    owner.minorPlayed = ['M033_NightPasture']
    ;(viewer as PlayerState & { borrowedPlayedCardAnimalZones: AnimalReorgState['zones'] })
      .borrowedPlayedCardAnimalZones = [
        {
          id: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
          zoneType: 'card',
          cardId: 'M033_NightPasture',
          ownerPlayerId: 'p1',
          animalOwnerPlayerId: 'p2',
          displayOwnerName: 'Owner',
          displaySource: 'borrowed-played-card',
          animalType: null,
          animalCount: 0,
          capacity: 1,
        },
      ]
    const reorg = animalReorgState()
    reorg.zones.push({
      id: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
      zoneType: 'card',
      cardId: 'M033_NightPasture',
      ownerPlayerId: 'p1',
      animalOwnerPlayerId: 'p2',
      displayOwnerName: 'Owner',
      displaySource: 'borrowed-played-card',
      animalType: 'horse',
      animalCount: 1,
      capacity: 1,
    })

    const display = buildBorrowedPlayedCardDisplays(state, viewer, reorg)

    expect(display).toEqual([
      expect.objectContaining({
        animalType: 'horse',
        animalCount: 1,
        zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
        cardId: 'M033_NightPasture',
        displaySource: 'borrowed-played-card',
        isReorgDraft: true,
      }),
    ])
  })

  it('does not overlay another animal owner borrowed draft zone when metadata is missing', () => {
    const state = gameState()
    const owner = state.players[0]!
    const viewer = state.players[1]!
    owner.name = 'Owner'
    owner.minorPlayed = ['M033_NightPasture']
    ;(viewer as PlayerState & { borrowedPlayedCardAnimalZones: AnimalReorgState['zones'] })
      .borrowedPlayedCardAnimalZones = [
        {
          id: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
          zoneType: 'card',
          cardId: 'M033_NightPasture',
          ownerPlayerId: 'p1',
          animalOwnerPlayerId: 'p2',
          displayOwnerName: 'Owner',
          displaySource: 'borrowed-played-card',
          animalType: null,
          animalCount: 0,
          capacity: 1,
        },
      ]
    const reorg = animalReorgState()
    reorg.zones.push({
      id: 'card:M033_NightPasture:owner:p1:animalOwner:p3',
      zoneType: 'card',
      cardId: 'M033_NightPasture',
      displayOwnerName: 'Owner',
      displaySource: 'borrowed-played-card',
      animalType: 'horse',
      animalCount: 1,
      capacity: 1,
    })

    const display = buildBorrowedPlayedCardDisplays(state, viewer, reorg)

    expect(display).toEqual([
      expect.objectContaining({
        animalType: null,
        animalCount: 0,
        zoneId: 'card:M033_NightPasture:owner:p1:animalOwner:p2',
        isReorgDraft: false,
      }),
    ])
  })

  it('builds farm-card display from recorded zones after reorg', () => {
    const target = player()
    ;(target as PlayerState & { farmCardAnimalZones: AnimalReorgState['zones'] }).farmCardAnimalZones = [{
      id: 'card:M034_HomeWood@0-0', zoneType: 'card', cardId: 'M034_HomeWood',
      displaySource: 'farm-position', farmPosition: { row: 0, col: 0 },
      animalType: 'horse', animalCount: 1, animalCounts: { horse: 1 }, capacity: 1,
      allowedAnimalTypes: ['boar', 'cattle', 'horse'],
    }]
    const display = buildFarmCardDisplayMap(target, null)
    expect(display.get('0-0')).toEqual([{
      animalType: 'horse',
      animalCount: 1,
      animalCounts: { horse: 1 },
      capacity: 1,
      zoneId: 'card:M034_HomeWood@0-0',
      allowedAnimalTypes: ['boar', 'cattle', 'horse'],
      isReorgDraft: false,
    }])
  })

  it('overlays each draft on its own zone without hiding another card on the tile', () => {
    const target = player()
    const zones: AnimalReorgState['zones'] = [
      { id: 'card:F011_CowBell@1-2', cardId: 'F011_CowBell', zoneType: 'card',
        farmPosition: { row: 1, col: 2 }, animalType: 'cattle', animalCount: 1, capacity: 2 },
      { id: 'card:H148_SheepHerder@1-2', cardId: 'H148_SheepHerder', zoneType: 'card',
        farmPosition: { row: 1, col: 2 }, animalType: 'sheep', animalCount: 0, capacity: 2 },
    ]
    const draft = animalReorgState()
    draft.zones = [{ ...zones[1]!, animalCount: 2 }]
    const display = buildFarmCardDisplayMap(Object.assign(target, { farmCardAnimalZones: zones }), draft)
    expect(display.get('1-2')).toMatchObject([
      { zoneId: zones[0]!.id, animalCount: 1, isReorgDraft: false },
      { zoneId: zones[1]!.id, animalCount: 2, isReorgDraft: true },
    ])
  })

  it('builds empty farm-position card animal zones outside reorg', () => {
    const target = player()
    ;(target as PlayerState & { farmCardAnimalZones: AnimalReorgState['zones'] })
      .farmCardAnimalZones = [
        {
          id: 'card:M035_HorseTrough@1-2',
          zoneType: 'card',
          cardId: 'M035_HorseTrough',
          displaySource: 'farm-position',
          farmPosition: { row: 1, col: 2 },
          animalType: 'horse',
          animalCount: 0,
          capacity: 2,
          allowedAnimalType: 'horse',
        },
      ]

    const display = buildFarmCardDisplayMap(target, null)

    expect(display.get('1-2')).toEqual([{
      animalType: 'horse',
      animalCount: 0,
      animalCounts: undefined,
      allowedAnimalType: 'horse',
      allowedAnimalTypes: undefined,
      capacity: 2,
      zoneId: 'card:M035_HorseTrough@1-2',
      isReorgDraft: false,
    }])
  })

  it('blocks assigning a second occupied card zone past exclusive limit', () => {
    const reorg = animalReorgState()
    reorg.zones.push(
      {
        id: 'card:M035_HorseTrough@0,0',
        zoneType: 'card',
        cardId: 'M035_HorseTrough',
        animalType: 'horse',
        animalCount: 1,
        capacity: 1,
        occupiedZoneLimit: 1,
      },
      {
        id: 'card:M035_HorseTrough@0,1',
        zoneType: 'card',
        cardId: 'M035_HorseTrough',
        animalType: null,
        animalCount: 0,
        capacity: 1,
        occupiedZoneLimit: 1,
      },
    )

    expect(wouldExceedZoneOccupancyLimit(reorg.zones, 'card:M035_HorseTrough@0,1')).toBe(true)
    expect(wouldExceedZoneOccupancyLimit(reorg.zones, 'card:M035_HorseTrough@0,0')).toBe(false)
    reorg.zones.find((zone) => zone.id === 'card:M035_HorseTrough@0,0')!.ownerPlayerId = 'p1'
    reorg.zones.find((zone) => zone.id === 'card:M035_HorseTrough@0,1')!.ownerPlayerId = 'p2'
    expect(wouldExceedZoneOccupancyLimit(reorg.zones, 'card:M035_HorseTrough@0,1')).toBe(false)
  })

  it('keeps explicit independent groups separate from the same card fallback group', () => {
    const zones: AnimalReorgState['zones'] = [
      { id: 'fallback', zoneType: 'card', cardId: 'holder', ownerPlayerId: 'p1', animalType: null, animalCount: 0, capacity: 1, occupiedZoneLimit: 1 },
      { id: 'independent', zoneType: 'card', cardId: 'holder', ownerPlayerId: 'p1', occupancyGroup: 'independent', animalType: 'sheep', animalCount: 1, capacity: 1, occupiedZoneLimit: 1 },
    ]
    expect(wouldExceedZoneOccupancyLimit(zones, 'fallback')).toBe(false)
  })

  it('honors the strictest occupied-zone limit shared by group members', () => {
    const zones: AnimalReorgState['zones'] = [
      { id: 'empty', zoneType: 'card', occupancyGroup: 'shared', animalType: null, animalCount: 0, capacity: 1, occupiedZoneLimit: 2 },
      { id: 'occupied', zoneType: 'card', occupancyGroup: 'shared', animalType: 'sheep', animalCount: 1, capacity: 1, occupiedZoneLimit: 1 },
    ]
    expect(wouldExceedZoneOccupancyLimit(zones, 'empty')).toBe(true)
  })

  it('blocks one more animal on an occupied or empty zone once the group animal limit is reached', () => {
    const zones = (last: number): AnimalReorgState['zones'] => [2, last, 0].map((animalCount, index) => ({
      id: `space-${index}`, zoneType: 'card', cardId: 'F011_CowBell', ownerPlayerId: 'p1', capacity: 2, groupAnimalLimit: 4,
      animalType: animalCount > 0 ? 'cattle' : null, animalCount,
    }))
    expect(wouldExceedZoneOccupancyLimit(zones(1), 'space-1')).toBe(false)
    expect(wouldExceedZoneOccupancyLimit(zones(1), 'space-2')).toBe(false)
    expect(wouldExceedZoneOccupancyLimit(zones(2), 'space-2')).toBe(true)
    const crowded = zones(1)
    crowded[2] = { ...crowded[2]!, animalType: 'cattle', animalCount: 1 }
    expect(wouldExceedZoneOccupancyLimit(crowded, 'space-1')).toBe(true)
  })

  it('preserves the fence prompt and actor after animal reorganization', () => {
    const pending: PendingAnimalReorg = { playerIndex: 1, spaceId: 'farm-redevelopment' }
    const choice = buildPendingChoiceFromReorgProgress(
      {
        promptKey: 'ui.interactionFenceSelect',
        choice: [{ value: 'x', labelKey: 'x' }],
      },
      pending,
    )
    expect(choice).toEqual({
      promptKey: 'ui.interactionFenceSelect',
      options: [{ value: 'x', labelKey: 'x' }],
      playerIndex: 1,
      spaceId: 'farm-redevelopment',
    })
  })

  it('requires discard confirmation when animals remain unassigned', () => {
    expect(hasUnassignedAnimals({ sheep: 2, boar: 0, cattle: 0 })).toBe(true)
    expect(shouldShowAnimalDiscardPrompt(
      { zones: [], confirmDiscard: false },
      { sheep: 2, boar: 0, cattle: 0 },
    )).toBe(true)
    expect(shouldShowAnimalDiscardPrompt(
      { zones: [], confirmDiscard: true },
      { sheep: 2, boar: 0, cattle: 0 },
    )).toBe(false)
    expect(shouldShowAnimalDiscardPrompt(
      { zones: [], confirmDiscard: false },
      { sheep: 0, boar: 0, cattle: 0 },
    )).toBe(false)
  })

  it('plans harvest reorg handoff when pending animals remain', () => {
    const plan = buildPostReorgPlan({
      reorgSource: 'harvest-breed',
      nextState: gameState(),
      spaceId: 'forest',
      hasPendingAnimals: (candidate) => candidate.id === 'p2',
    })
    expect(plan.type).toBe('harvestNextPlayer')
    if (plan.type === 'harvestNextPlayer') {
      expect(plan.pendingPlayerIndex).toBe(1)
    }
  })

  it('plans action-space branch with target lookup', () => {
    const plan = buildPostReorgPlan({
      reorgSource: 'forest',
      nextState: gameState(),
      spaceId: 'forest',
      hasPendingAnimals: () => false,
    })
    expect(plan.type).toBe('actionSpace')
    if (plan.type === 'actionSpace') {
      expect(plan.hasTargetSpace).toBe(true)
    }
  })

  it('maps engine choice progress to reset flags and pending choice', () => {
    const pending: PendingAnimalReorg = {
      playerIndex: 0,
      spaceId: 'farm-redevelopment',
    }
    const plan = buildReorgEngineProgressPlan({
      progress: {
        type: 'choice',
        promptKey: 'ui.interactionFenceSelect',
        choice: [{ value: 'a', labelKey: 'a' }],
      },
      pendingAnimalReorg: pending,
      players: gameState().players,
      currentPlayerIndex: 0,
      nextPlayerIndex: () => 1,
    })
    expect(plan.type).toBe('choice')
    if (plan.type === 'choice') {
      expect(plan.resetFenceSelection).toBe(true)
      expect(plan.resetStableSelection).toBe(false)
    }
  })

  it('maps engine done progress to next-player advance plan', () => {
    const plan = buildReorgEngineProgressPlan({
      progress: { type: 'done' },
      pendingAnimalReorg: { playerIndex: 0, spaceId: 'forest' },
      players: gameState().players,
      currentPlayerIndex: 0,
      nextPlayerIndex: () => 1,
    })
    expect(plan.type).toBe('advance')
    if (plan.type === 'advance') {
      expect(plan.pendingNextPlayerIndex).toBe(1)
    }
  })
})
