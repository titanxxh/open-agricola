import { installOfficialCardRegistry } from '../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'
import type { GameState, PlayerState, Resource } from '../../contract/types'
import { computeScores } from '../scoring'
import '../../cards/D/D025_WitchesDanceFloor'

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

const createPlayer = (): PlayerState => ({
  id: 'p1',
  name: 'P1',
  color: 'red',
  resources: emptyResources(),
  rooms: 2,
  houseType: 'wood',
  fields: [],
  fences: 0,
  roomTiles: [
    { row: 0, col: 0 },
    { row: 0, col: 1 },
  ],
  stableTiles: [],
  improvements: [],
  minorHand: [],
  minorPlayed: [],
  occupationHand: [],
  occupationPlayed: [],
  playedCards: [],
  houseAnimals: {},
  stableAnimals: {},
  pastures: [],
  fenceSegments: [],
  majorEffects: { wellRounds: 0 },
  startPlayer: false,
  extraOccupationsFromCards: [],
})

const createState = (player: PlayerState): GameState => ({
  round: 1,
  currentPlayerIndex: 0,
  players: [player],
  actionSpaces: [],
  log: [],
  roundActionOrder: Array.from({ length: 14 }).map(() => null),
  gameSeed: 1,
  availableMajorImprovements: [],
  futureMeeples: [],
  pendingFutureMeeples: [],
  gameOver: false,
})

describe('D25 scoring', () => {
  it('extraOccupationsFromCards does NOT affect the cards category total (no occupation-quantity tier exists)', () => {
    const player = createPlayer()
    player.occupationPlayed.push('A001_FieldWatcher', 'A002_Cottager')
    player.minorPlayed.push('D025_WitchesDanceFloor')
    player.extraOccupationsFromCards.push('D025_WitchesDanceFloor')

    const [result] = computeScores(createState(player))!
    const byKey = new Map(result!.categories.map((c) => [c.key, c]))

    const cardEntries = byKey.get('cards')?.entries ?? []
    const occupationEntries = cardEntries.filter(
      (e) => e.type === 'card' && e.cardType === 'occupation',
    )
    const minorEntries = cardEntries.filter(
      (e) => e.type === 'card' && e.cardType === 'minor',
    )

    expect(occupationEntries).toHaveLength(2)
    expect(minorEntries).toHaveLength(1)

    expect(byKey.get('cards')?.total).toBe(0)
  })

  it('field scoring is NOT affected by D25 (D25 never writes to player.fields)', () => {
    const player = createPlayer()
    player.fields.push({ row: 1, col: 0, stacks: [] })
    player.minorPlayed.push('D025_WitchesDanceFloor')
    player.extraOccupationsFromCards.push('D025_WitchesDanceFloor')

    const fieldsBefore = player.fields.length

    const [result] = computeScores(createState(player))!
    const byKey = new Map(result!.categories.map((c) => [c.key, c]))

    expect(player.fields.length).toBe(fieldsBefore)

    expect(byKey.get('fields')?.quantity).toBe(1)
    expect(byKey.get('fields')?.total).toBe(-1)
  })

  it('extraOccupationsFromCards without corresponding minorPlayed entry does not appear in per-card scan', () => {
    const player = createPlayer()
    player.extraOccupationsFromCards.push('D025_WitchesDanceFloor')

    const [result] = computeScores(createState(player))!
    const byKey = new Map(result!.categories.map((c) => [c.key, c]))

    expect(byKey.get('cards')?.entries ?? []).toHaveLength(0)
  })
})
