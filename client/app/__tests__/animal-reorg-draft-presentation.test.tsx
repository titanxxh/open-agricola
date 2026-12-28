// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { emptyResources } from '../../../shared/contract/state-constants'
import type { GameState, PlayerState } from '../../../shared/contract/types'
import type { ClientInteractionState } from '../../../shared/contract/protocol/game'
import { useAnimalReorgDraftPresentation } from '../animal-reorg-draft-presentation'

const player = (overrides: Partial<PlayerState> = {}): PlayerState => ({
  id: 'p1',
  name: 'P1',
  color: 'red',
  resources: { ...emptyResources, sheep: 2, boar: 1, cattle: 0, horse: 1 },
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
  stats: {} as PlayerState['stats'],
  ...overrides,
})

const state = (target = player()): GameState => ({
  players: [target],
  currentPlayerIndex: 0,
  round: 1,
  phase: 'work',
  actionSpaces: [],
  events: [],
  rngState: 1,
  deck: { minor: [], occupation: [] },
  publicMajorIds: [],
  majorDeck: [],
  publicEventArchive: [],
  nextPublicEventArchivePacketSeq: 1,
}) as GameState

const animalReorgInteraction = (): ClientInteractionState => ({
  stateId: 'wait',
  playerIndex: 0,
  spaceId: 'animal-reorg',
  promptKey: 'ui.interactionReorgAnimalsTitle',
  request: {
    kind: 'animal-reorg',
    zones: [
      {
        id: 'pasture-1',
        zoneType: 'pasture',
        animalType: null,
        animalCount: 0,
        capacity: 2,
      },
      {
        id: 'card:mixed',
        zoneType: 'card',
        animalType: null,
        animalCount: 0,
        animalCounts: {},
        allowedAnimalType: null,
        capacity: 2,
      },
    ],
  },
})

describe('useAnimalReorgDraftPresentation', () => {
  it('mixes up to the server species limit in a pasture the server lets mix', () => {
    const target = player({ resources: { ...emptyResources, sheep: 2, boar: 2, cattle: 1 } })
    const interaction = animalReorgInteraction()
    if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg') throw new Error('animal-reorg')
    interaction.request.zones = [
      { id: 'pasture-1', zoneType: 'pasture', animalType: null, animalCount: 0, allowedAnimalType: null, maxAnimalTypes: 2, capacity: 4 },
      { id: 'pasture-2', zoneType: 'pasture', animalType: null, animalCount: 0, capacity: 2 },
    ]
    const { result } = renderHook(() => useAnimalReorgDraftPresentation({
      state: state(target), pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
    }))
    act(() => result.current.syncFromInteraction(interaction, state(target)))
    for (const type of ['sheep', 'boar', 'cattle'] as const) act(() => result.current.controls.adjustAnimal('pasture-1', type, 1))
    act(() => result.current.controls.adjustAnimal('pasture-1', 'boar', 1))
    act(() => result.current.controls.adjustAnimal('pasture-2', 'sheep', 1))
    act(() => result.current.controls.adjustAnimal('pasture-2', 'cattle', 1))

    expect(result.current.submitDraft.animalReorgZones).toEqual([
      expect.objectContaining({ id: 'pasture-1', animalType: null, animalCount: 3, animalCounts: { sheep: 1, boar: 2 } }),
      expect.objectContaining({ id: 'pasture-2', animalType: 'cattle', animalCount: 1 }),
    ])
  })

  it('lets only the species of a reserved place use it, once one of them has an ordinary place', () => {
    const target = player({ resources: { ...emptyResources, sheep: 20, boar: 20 } })
    const interaction = animalReorgInteraction()
    if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg') throw new Error('animal-reorg')
    interaction.request.zones = [
      { id: 'pasture-1', zoneType: 'pasture', animalType: null, animalCount: 0, capacity: 2, reservedCapacity: { sheep: 2 } },
      { id: 'pasture-2', zoneType: 'pasture', animalType: null, animalCount: 0, capacity: 2, reservedCapacity: { sheep: 2 } },
      { id: 'pasture-3', zoneType: 'pasture', animalType: null, animalCount: 0, allowedAnimalType: null, capacity: 2, reservedCapacity: { sheep: 2 } },
      { id: 'pasture-4', zoneType: 'pasture', animalType: null, animalCount: 0, allowedAnimalType: null, capacity: 2, reservedCapacity: { sheep: 2 } },
      { id: 'stable:0-0', zoneType: 'stable', animalType: null, animalCount: 0, capacity: 1, reservedCapacity: { sheep: 1 } },
    ]
    const { result } = renderHook(() => useAnimalReorgDraftPresentation({
      state: state(target), pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
    }))
    act(() => result.current.syncFromInteraction(interaction, state(target)))
    const press = (zoneId: string, type: 'sheep' | 'boar', times: number) => {
      for (let i = 0; i < times; i += 1) act(() => result.current.controls.adjustAnimal(zoneId, type, 1))
    }
    press('pasture-1', 'sheep', 6)
    press('pasture-2', 'boar', 6)
    press('pasture-3', 'boar', 1)
    press('pasture-3', 'sheep', 6)
    press('pasture-4', 'boar', 6)
    press('pasture-4', 'sheep', 6)
    press('stable:0-0', 'sheep', 6)

    expect(result.current.submitDraft.animalReorgZones).toMatchObject([
      { animalType: 'sheep', animalCount: 4 },
      { animalType: 'boar', animalCount: 2 },
      { animalType: null, animalCount: 4, animalCounts: { sheep: 3, boar: 1 } },
      { animalType: 'boar', animalCount: 2 },
      { animalType: 'sheep', animalCount: 2 },
    ])
  })

  it('removes species one by one from a stored mix after the pasture lost its permission to mix', () => {
    const target = player({ resources: { ...emptyResources, sheep: 2, boar: 2, cattle: 0 } })
    const interaction = animalReorgInteraction()
    if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg') throw new Error('animal-reorg')
    interaction.request.zones = [
      { id: 'pasture-1', zoneType: 'pasture', animalType: null, animalCount: 4, animalCounts: { sheep: 2, boar: 2 }, capacity: 4 },
      { id: 'pasture-2', zoneType: 'pasture', animalType: null, animalCount: 0, capacity: 2 },
    ]
    const { result } = renderHook(() => useAnimalReorgDraftPresentation({
      state: state(target), pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
    }))
    act(() => result.current.syncFromInteraction(interaction, state(target)))
    act(() => result.current.controls.adjustAnimal('pasture-1', 'boar', -1))
    expect(result.current.submitDraft.animalReorgZones[0]).toMatchObject({ animalType: null, animalCount: 3, animalCounts: { sheep: 2, boar: 1 } })
    act(() => result.current.controls.adjustAnimal('pasture-1', 'boar', -1))
    act(() => result.current.controls.adjustAnimal('pasture-2', 'boar', 1))
    act(() => result.current.controls.adjustAnimal('pasture-2', 'boar', 1))

    expect(result.current.submitDraft.animalReorgZones).toEqual([
      expect.objectContaining({ id: 'pasture-1', animalType: 'sheep', animalCount: 2 }),
      expect.objectContaining({ id: 'pasture-2', animalType: 'boar', animalCount: 2 }),
    ])
    expect(result.current.submitDraft.animalReorgZones[0]!.animalCounts).toBeUndefined()
  })

  it('preserves manual changes on repeated snapshots and resets when inventory changes', () => {
    const snapshot = state()
    const { result } = renderHook(() => useAnimalReorgDraftPresentation({
      state: snapshot, pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
    }))
    act(() => result.current.syncFromInteraction(animalReorgInteraction(), snapshot))
    act(() => result.current.controls.adjustAnimal('pasture-1', 'sheep', 1))
    act(() => result.current.syncFromInteraction(structuredClone(animalReorgInteraction()), snapshot))
    expect(result.current.reorgTotals.sheep).toBe(1)
    const changed = structuredClone(snapshot)
    changed.players[0]!.resources.sheep = 1
    act(() => result.current.syncFromInteraction(animalReorgInteraction(), changed))
    expect(result.current.reorgTotals.sheep).toBe(0)
  })

  it('owns animal reorg draft lifecycle and submit payload', () => {
    const confirm = vi.fn()
    const { result } = renderHook(() =>
      useAnimalReorgDraftPresentation({
        state: state(),
        pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
      }),
    )

    act(() => result.current.syncFromInteraction(animalReorgInteraction(), state()))
    expect(result.current.isActive).toBe(true)
    expect(result.current.animalReorg?.confirmDiscard).toBe(false)

    act(() => result.current.controls.adjustAnimal('pasture-1', 'sheep', 1))
    act(() => result.current.controls.adjustAnimal('pasture-1', 'sheep', 1))
    act(() => result.current.controls.adjustAnimal('card:mixed', 'boar', 1))
    act(() => result.current.controls.adjustAnimal('card:mixed', 'horse', 1))

    expect(result.current.submitDraft.animalReorgZones).toEqual([
      expect.objectContaining({ id: 'pasture-1', animalType: 'sheep', animalCount: 2 }),
      expect.objectContaining({
        id: 'card:mixed',
        animalType: null,
        animalCount: 2,
        animalCounts: { boar: 1, horse: 1 },
      }),
    ])
    expect(result.current.hasReorgOverflow).toBe(false)

    act(() => result.current.controls.adjustAnimal('pasture-1', 'sheep', -1))
    expect(result.current.reorgTotals.sheep).toBe(1)
    expect(result.current.reorgAvailable?.sheep).toBe(2)

    act(() => result.current.controls.confirm(
      { sheep: 1, boar: 0, cattle: 0, horse: 0 },
      confirm,
    ))
    expect(confirm).not.toHaveBeenCalled()
    expect(result.current.animalReorg?.confirmDiscard).toBe(true)

    act(() => result.current.controls.cancelDiscardPrompt())
    expect(result.current.animalReorg?.confirmDiscard).toBe(false)

    act(() => result.current.controls.adjustAnimal('pasture-1', 'sheep', 1))
    act(() => result.current.controls.confirm(
      { sheep: 0, boar: 0, cattle: 0, horse: 0 },
      confirm,
    ))
    expect(confirm).toHaveBeenCalledWith('confirm')

    act(() => result.current.reset())
    expect(result.current.animalReorg).toBe(null)
    expect(result.current.submitDraft.animalReorgZones).toBeUndefined()
  })
})

it('restores the same cooking draft after an intervening player-switch confirmation', () => {
  const snapshot = state()
  const requestKey = 'market-reorganization'
  const pending = { ...animalReorgInteraction(), requestKey }
  const { result } = renderHook(() => useAnimalReorgDraftPresentation({
    state: snapshot, pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
  }))

  act(() => result.current.syncFromInteraction(pending, snapshot))
  act(() => result.current.controls.adjustAnimal('pasture-1', 'sheep', 1))
  act(() => result.current.retainForCooking(requestKey))
  act(() => result.current.syncFromInteraction({
    stateId: 'wait',
    requestKey: 'reaction-player-switch',
    playerIndex: 1,
    spaceId: 'animal-reorg',
    allowedCommands: ['confirmPlayerSwitch'],
    anytimeActions: [],
    request: { kind: 'confirm-player-switch', fromPlayerIndex: 0, toPlayerIndex: 1 },
  }, snapshot))
  expect(result.current.isActive).toBe(false)

  const afterCooking = state(player({
    resources: { ...emptyResources, sheep: 1, boar: 1, horse: 1, food: 2 },
  }))
  act(() => result.current.syncFromInteraction(pending, afterCooking))
  expect(result.current.submitDraft.animalReorgZones?.[0]).toMatchObject({
    id: 'pasture-1', animalType: 'sheep', animalCount: 1,
  })
})

it('keeps the animals in reserved places when it restores a cooking draft', () => {
  const holding = (boar: number) => state(player({ resources: { ...emptyResources, sheep: 4, boar } }))
  const interaction = animalReorgInteraction()
  if (interaction.stateId !== 'wait' || interaction.request.kind !== 'animal-reorg') throw new Error('animal-reorg')
  interaction.request.zones = [
    { id: 'pasture-1', zoneType: 'pasture', animalType: 'sheep', animalCount: 4, capacity: 2, reservedCapacity: { sheep: 2 } },
  ]
  const pending = { ...interaction, requestKey: 'market-reorganization' }
  const { result } = renderHook(() => useAnimalReorgDraftPresentation({
    state: holding(1), pendingAnimalReorg: { playerIndex: 0, spaceId: 'animal-reorg' },
  }))
  act(() => result.current.syncFromInteraction(pending, holding(1)))
  act(() => result.current.retainForCooking('market-reorganization'))
  act(() => result.current.syncFromInteraction(pending, holding(0)))

  expect(result.current.submitDraft.animalReorgZones).toMatchObject([{ id: 'pasture-1', animalType: 'sheep', animalCount: 4 }])
})
