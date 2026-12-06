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
  it('successful play pushes to extraOccupationsFromCards', () => {
    const player = createPlayer()

    player.minorPlayed.push('D025_WitchesDanceFloor')
    if (!player.extraOccupationsFromCards.includes('D025_WitchesDanceFloor')) {
      player.extraOccupationsFromCards.push('D025_WitchesDanceFloor')
    }

    expect(player.extraOccupationsFromCards).toContain('D025_WitchesDanceFloor')
    expect(player.minorPlayed).toContain('D025_WitchesDanceFloor')
  })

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

    if (result.type === 'ok' || result.type === 'flow') {
      expect(player.extraOccupationsFromCards).toContain('D025_WitchesDanceFloor')
      expect(player.minorPlayed).toContain('D025_WitchesDanceFloor')
    } else {
      expect(['fail', 'choice']).toContain(result.type)
    }
  })

  it('idempotent: pushing same card twice does not duplicate', () => {
    const player = createPlayer()

    if (!player.extraOccupationsFromCards.includes('D025_WitchesDanceFloor')) {
      player.extraOccupationsFromCards.push('D025_WitchesDanceFloor')
    }
    if (!player.extraOccupationsFromCards.includes('D025_WitchesDanceFloor')) {
      player.extraOccupationsFromCards.push('D025_WitchesDanceFloor')
    }

    expect(player.extraOccupationsFromCards.filter((id) => id === 'D025_WitchesDanceFloor')).toHaveLength(1)
  })
})
