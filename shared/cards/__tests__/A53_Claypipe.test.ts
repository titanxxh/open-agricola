import { installOfficialCardRegistry } from './card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'

import type { GameState, PlayerState } from '../../contract/types'
import { playImprovement } from '../../actions/effects/improvement'
import { getCardEffect } from '../card-effects'

import '../A/A053_Claypipe'

const createPlayer = (): PlayerState => ({
  id: 'p1',
  name: 'P1',
  color: 'red',
  resources: {
    wood: 0,
    clay: 1,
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
  minorHand: ['A053_Claypipe'],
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

const createState = (player: PlayerState): GameState => ({
  round: 3,
  roundPhase: 'work',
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
} as GameState)

describe('A053_Claypipe', () => {
  it('triggers on return home when 7 building resources were gained before playing it', () => {
    const player = createPlayer()
    const state = createState(player)
    player.cardStates.A053_Claypipe = { extraData: { workPhaseTally: { round: 3, amounts: { [player.id]: 7 } } } }

    const playResult = playImprovement(state, player, 'minor:A053_Claypipe', 'any')
    expect(playResult.type).toBe('ok')
    expect(player.minorPlayed).toContain('A053_Claypipe')
    expect(player.cardStates?.A053_Claypipe?.infobox).toBe('7 / 7')

    const effect = getCardEffect('A053_Claypipe')
    expect(effect?.onReturnHome).toBeDefined()
    const flow = effect?.onReturnHome?.(state, player)
    expect(flow).toEqual({ type: 'leaf', actionId: 'gain', params: { food: 2 }, sourceCard: 'A053_Claypipe' })
    expect(player.cardStates?.A053_Claypipe?.infobox).toBe('0 / 7')
  })

  it('does not trigger on return home when only 6 building resources were gained before playing it', () => {
    const player = createPlayer()
    const state = createState(player)
    player.cardStates.A053_Claypipe = { extraData: { workPhaseTally: { round: 3, amounts: { [player.id]: 6 } } } }

    const playResult = playImprovement(state, player, 'minor:A053_Claypipe', 'any')
    expect(playResult.type).toBe('ok')
    expect(player.cardStates?.A053_Claypipe?.infobox).toBe('6 / 7')

    const effect = getCardEffect('A053_Claypipe')
    const flow = effect?.onReturnHome?.(state, player)
    expect(flow).toBeUndefined()
    expect(player.cardStates?.A053_Claypipe?.infobox).toBe('0 / 7')
  })
})
