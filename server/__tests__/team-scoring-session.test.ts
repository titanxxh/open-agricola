import { expect, it } from 'vitest'
import { createOpeningSession } from './_helpers/session-fixtures'
import { serializeSessionSnapshot, rehydrateState } from '../../shared/session/serialization'
import { GameSession } from '../game/authoritative-session'
import { buildInitialStateOptions, parseGameSetupRequest } from '../game/game-setup-options'

it.each([
  { scoring: 'sum', total: -28 }, { scoring: 'product', total: 0 },
  { scoring: 'category-min', total: -14 }, { scoring: 'total-min', total: -14 },
])('starts, restores and finishes a four-seat Multihand game with $scoring results', ({ scoring, total }) => {
  const options = buildInitialStateOptions(parseGameSetupRequest({ playerCount: 4,
    teamConfig: { mode: 'multihand', seatsPerTeam: 2, seating: 'separated', scoring },
  }, null, undefined, { allowTeamRooms: true }))
  const session = createOpeningSession({ seed: 42, options,
    expected: { phase: 'playing', roundPhase: 'work', interaction: { stateId: 'idle' } } })
  try {
    expect(session.state).toMatchObject({ team: { playerTeams: [0, 1, 0, 1] } })
    const snapshot = session.withCtx(() => serializeSessionSnapshot(session.state, session))
    const restored = new GameSession(rehydrateState(JSON.parse(JSON.stringify(snapshot))))
    try {
      expect(restored.state).toMatchObject({ team: { playerTeams: [0, 1, 0, 1] } })
      const state = restored.getState().state
      state.round = 14
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']; player.occupationHand = ['__test_placeholder__']
      }
      restored.loadState(state)
      const finished = restored.invokeAfterRoundEnd()
      expect(finished).toMatchObject({ ok: true, state: { gameOver: true }, interaction: { stateId: 'gameover' },
        teamScores: [
          { teamIndex: 0, playerIds: ['p1', 'p3'], scoring, rank: 1, total },
          { teamIndex: 1, playerIds: ['p2', 'p4'], scoring, rank: 1, total },
        ],
      })
      expect(finished.scores).toHaveLength(4)
    } finally { restored.dispose() }
  } finally { session.dispose() }
})

it('counts the weakest teammate in each Irrigation category', () => {
  const session = createOpeningSession({ seed: 42,
    options: buildInitialStateOptions(parseGameSetupRequest({ playerCount: 4, enableIrrigation: true,
      teamConfig: { mode: 'team', seatsPerTeam: 2, seating: 'separated', scoring: 'category-min', teammateVisibility: 'shared' },
    }, null, undefined, { allowTeamRooms: true })),
    expected: { phase: 'playing', roundPhase: 'work', interaction: { stateId: 'idle' } } })
  try {
    const { state } = session.getState()
    state.round = 14
    for (const player of state.players) {
      player.minorHand = ['__test_placeholder__']; player.occupationHand = ['__test_placeholder__']
    }
    Object.assign(state.players[0]!.resources, { fruit: 7 })
    Object.assign(state.players[2]!.resources, { fruit: 3 })
    state.players[0]!.canals = ['H-1-4', 'H-1-3', 'H-1-2']
    session.loadState(state)
    const finished = session.invokeAfterRoundEnd()
    const fruitAndWater = (teamIndex: number) => finished.teamScores?.[teamIndex]?.categories
      .filter(({ key }) => ['fruits', 'fruitTrees', 'canals'].includes(key))
    expect(fruitAndWater(0)).toEqual([
      { key: 'fruits', total: 2, playerIds: ['p3'] },
      { key: 'fruitTrees', total: -1, playerIds: ['p1', 'p3'] },
      { key: 'canals', total: -1, playerIds: ['p3'] },
    ])
    expect(fruitAndWater(1)?.map(({ total }) => total)).toEqual([-1, -1, -1])
  } finally { session.dispose() }
})

it('keeps ordinary two-player games outside Team scoring', () => {
  const session = createOpeningSession({ seed: 42, options: { deckIds: ['A', 'B', 'C', 'D', 'E'] },
    expected: { phase: 'playing', roundPhase: 'work', interaction: { stateId: 'idle' } } })
  try {
    expect(session.state).not.toHaveProperty('team')
    expect(session.getState()).not.toHaveProperty('teamScores')
  } finally { session.dispose() }
})
