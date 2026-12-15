import { ActionHookRegistry } from '../hooks'
import { installOfficialCardRegistry } from '../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'
import {
  canStartFencing,
  getFenceCount,
} from '../effects/fencing'
import { validateFenceSelection } from '../../domain/farmyard'
import type { GameState, PlayerState } from '../../contract/types'
import { createInitialPlayerStats } from '../../session/stats'

const createPlayer = (): PlayerState => ({
  id: 'p1',
  name: 'P1',
  color: 'red',
  resources: {
    wood: 10, clay: 0, reed: 0, stone: 0, food: 0,
    grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0, begging: 0,
  },
  workers: [], rooms: 2, houseType: 'wood',
  fields: [], roomTiles: [], stableTiles: [], improvements: [],
  minorHand: [], minorPlayed: [], occupationHand: [], occupationPlayed: [],houseAnimals: {},
  stableAnimals: {}, pastures: [], fenceSegments: [],
  majorEffects: { wellRounds: 0 }, startPlayer: false,
  activeModifiers: [], cardStates: {},
  extraOccupationsFromCards: [], playedCards: [],
  stats: createInitialPlayerStats({ isFirstPlayer: false }), parentCards: { mother: null, father: null },
})

const tile00Edges = ['H-0-0', 'H-1-0', 'V-0-0', 'V-0-1']

describe('fencing pasture', () => {
  it('builds a single-tile pasture and consumes wood', () => {
    const player = createPlayer()
    const result = validateFenceSelection(player, tile00Edges)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.player.pastures.length).toBe(1)
    expect(getFenceCount(result.player)).toBe(4)
    expect(result.player.resources.wood).toBe(6)
  })

  it.each([true, false])('checks the Hedge Keeper discount for trueAction=%s', trueAction => {
    const player = createPlayer()
    player.resources.wood = 1
    player.occupationPlayed.push('A088_HedgeKeeper')
    const state = { actionSpaces: [], players: [player] } as unknown as GameState
    expect(canStartFencing(new ActionHookRegistry(), state, player, undefined, { trueAction })).toBe(trueAction)
  })
})
