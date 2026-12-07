import { installOfficialCardRegistry } from '../../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../../contract/types'
import { playMinorImprovement } from '../improvement'

import '../../../cards/D/D025_WitchesDanceFloor'

const createState = (): GameState => ({
  round: 1,
  currentPlayerIndex: 0,
  players: [],
  actionSpaces: [],
  log: [],
  roundActionOrder: [],
  gameSeed: 1,
  availableMajorImprovements: [],
  futureMeeples: [],
  pendingFutureMeeples: [],
  gameOver: false,
  workPhaseObtainedResources: {},
})

const createPlayer = (): PlayerState => ({
  id: 'p1',
  name: 'P1',
  color: 'red',
  resources: {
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
  },
  rooms: 2,
  houseType: 'wood',
  fields: [],
  fences: 0,
  roomTiles: [],
  stableTiles: [],
  improvements: [],
  minorHand: ['D025_WitchesDanceFloor'],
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
})

describe('D25 play side-effects', () => {
  it('playMinorImprovement branch: providesOccupation flag pushes to extraOccupationsFromCards', () => {
    const state = createState()
    const player = createPlayer()
    state.players = [player]

    const result = playMinorImprovement(
      state,
      player,
      'D025_WitchesDanceFloor',
      undefined,
      undefined,
      'minorAction',
    )

    expect(result).toEqual({
      type: 'ok',
      extraData: {
        playedFromHand: true,
        improvementPayment: { improvementId: 'D025_WitchesDanceFloor', resourcesPaid: {} },
      },
    })
    expect(player.minorHand).toEqual([])
    expect(player.minorPlayed).toEqual(['D025_WitchesDanceFloor'])
    expect(player.extraOccupationsFromCards).toEqual(['D025_WitchesDanceFloor'])
    expect(player.stats).toMatchObject({ totalMinorBuilt: 1, totalOccupationBuilt: 1 })
  })

  it('playMinorImprovement outside a Minor Improvement action fails and leaves the card in hand', () => {
    const state = createState()
    const player = createPlayer()
    state.players = [player]

    const result = playMinorImprovement(
      state,
      player,
      'D025_WitchesDanceFloor',
      undefined,
      undefined,
      'cardEffect',
    )

    expect(result).toEqual({ type: 'fail', errorKey: 'log.minorImprovementRequiresMinorAction' })
    expect(player.minorHand).toEqual(['D025_WitchesDanceFloor'])
    expect(player.minorPlayed).toEqual([])
    expect(player.extraOccupationsFromCards).toEqual([])
  })

  it('playMinorImprovement does not duplicate an existing occupation identity entry', () => {
    const state = createState()
    const player = createPlayer()
    player.extraOccupationsFromCards = ['D025_WitchesDanceFloor']
    state.players = [player]

    const result = playMinorImprovement(
      state,
      player,
      'D025_WitchesDanceFloor',
      undefined,
      undefined,
      'minorAction',
    )

    expect(result.type).toBe('ok')
    expect(player.minorPlayed).toEqual(['D025_WitchesDanceFloor'])
    expect(player.extraOccupationsFromCards).toEqual(['D025_WitchesDanceFloor'])
    expect(player.stats).toMatchObject({ totalMinorBuilt: 1, totalOccupationBuilt: 0 })
  })
})
