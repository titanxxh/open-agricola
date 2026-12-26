import { describe, expect, it } from 'vitest'
import {
  queueFutureMeeples,
  resolveFutureMeepleRequests,
} from '../internal/future-meeples'
import type { GameState, PlayerState, Resource } from '../../../contract/types'

const emptyResources = (): Resource => ({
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

const createPlayer = (overrides: Partial<PlayerState> = {}): PlayerState => ({
  id: 'p1',
  name: 'P1',
  color: 'red',
  resources: emptyResources(),
  workers: [],
  rooms: 2,
  houseType: 'wood',
  fields: [],
  roomTiles: [
    { row: 2, col: 0 },
    { row: 1, col: 0 },
  ],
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
  ...overrides,
})

const createState = (player: PlayerState, round = 1): GameState =>
  ({
    round,
    phase: 'playing',
    roundPhase: 'preparation',
    draft: null,
    currentPlayerIndex: 0,
    players: [player],
    actionSpaces: [],
    log: [],
    roundActionOrder: Array(14).fill(null),
    gameSeed: 1,
    availableMajorImprovements: [],
    futureMeeples: [],
    pendingFutureMeeples: [],
    gameOver: false,
    enableCommunityDeck: false,
    workPhaseObtainedResources: {},
  }) as unknown as GameState

const queueRoomTypeRequest = (state: GameState, playerId: string) => {
  queueFutureMeeples(state, {
    cardId: 'B014_Hawktower',
    playerId,
    entries: [{ round: 12, roomType: 'stone' }],
  })
}

describe('future-meeples roomType scheduling', () => {
  it('preserves roomType when resolveFutureMeepleRequests queues an entry', () => {
    const player = createPlayer({ houseType: 'stone' })
    const state = createState(player, 1)
    queueRoomTypeRequest(state, player.id)

    resolveFutureMeepleRequests(state)

    expect(state.pendingFutureMeeples).toHaveLength(0)
    expect(state.futureMeeples).toHaveLength(1)
    const entry = state.futureMeeples[0]!
    expect(entry.cardId).toBe('B014_Hawktower')
    expect(entry.round).toBe(12)
    expect(entry.roomType).toBe('stone')
  })
})
