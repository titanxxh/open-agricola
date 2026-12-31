import { afterEach, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const a = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']
const besideA = ['H-0-2', 'H-1-2', 'V-0-3']
const c = ['H-0-3', 'H-1-3', 'V-0-3', 'V-0-4']
const far = ['H-2-4', 'H-3-4', 'V-2-4', 'V-2-5']

const start = (old: 'empty' | 'A' | 'stray') => {
  const session = createWorkSession({
    seed: 2462,
    options: { playerCount: 2 },
    configure(state) {
      state.round = 9
      revealRoundSpaces(state, 'fencing')
      const player = state.players[0]!
      player.resources.wood = 15
      if (old === 'A') {
        player.pastures = [{ id: 'pasture-1', tiles: [{ row: 0, col: 1 }], animalType: null, animalCount: 0 }]
      }
      const edges = old === 'A' ? a : old === 'stray' ? ['H-0-0'] : []
      player.fenceSegments = edges.map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
    },
  })
  sessions.push(session)
  expect(session.getActionAvailability(0).fencing).toBe(true)
  const pending = session.takeAction(0, 'fencing')
  expect(pending.ok, pending.error).toBe(true)
  const { interaction } = pending
  if (interaction.stateId !== 'wait' || !interaction.requestKey) throw new Error('Expected fence selection')
  return { session, requestKey: interaction.requestKey }
}

it.each([
  { old: 'empty', name: 'A with a loose end', edges: [...a, 'H-0-2'], error: 'NO_ENCLOSED_AREA' },
  { old: 'A', name: 'just a loose end', edges: ['H-0-2'], error: 'NO_ENCLOSED_AREA' },
  { old: 'empty', name: 'two separate first pastures', edges: [...a, ...far], error: 'FENCE_NOT_CONNECTED' },
  { old: 'A', name: 'a corner contact', edges: ['H-1-2', 'H-2-2', 'V-1-2', 'V-1-3'], error: 'FENCE_NOT_CONNECTED' },
  { old: 'A', name: 'a bridge to C', edges: [...c, 'H-0-2'], error: 'NO_ENCLOSED_AREA' },
  { old: 'A', name: 'C alone', edges: c, error: 'FENCE_NOT_CONNECTED' },
  { old: 'A', name: 'B and a distant pasture', edges: [...besideA, ...far], error: 'FENCE_NOT_CONNECTED' },
] as const)('rejects $name on the quote and on commit, then accepts adjacent pastures', ({ old, edges, error }) => {
  const { session, requestKey } = start(old)
  const draft = { edges: [...edges] }
  expect(session.quoteFenceSelection(0, requestKey, draft)).toEqual({
    requestKey, valid: false, affordable: true, error, woodCost: edges.length,
  })
  expect(assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, draft)).error).toBe(error)

  const retry = { edges: old === 'A' ? besideA : [...a, ...besideA] }
  expect(session.quoteFenceSelection(0, requestKey, retry)).toEqual({
    requestKey, valid: true, affordable: true, error: null, woodCost: retry.edges.length,
  })
  const built = session.commitSelectionChoice(0, retry)
  expect(built.ok, built.error).toBe(true)
  expect(built.state.players[0]).toMatchObject({
    resources: { wood: 15 - retry.edges.length }, pastures: { length: 2 }, fenceSegments: { length: 7 },
  })
})

it('joins C to A through B even when C is selected first', () => {
  const { session } = start('A')
  const built = session.commitSelectionChoice(0, { edges: [...c, 'H-0-2', 'H-1-2'] })
  expect(built.ok, built.error).toBe(true)
  expect(built.state.players[0]).toMatchObject({ resources: { wood: 9 }, pastures: { length: 3 }, fenceSegments: { length: 10 } })
})

it('leaves a stray old fence in place without requiring the first pasture to touch it', () => {
  const { session } = start('stray')
  const built = session.commitSelectionChoice(0, { edges: far })
  expect(built.ok, built.error).toBe(true)
  const player = built.state.players[0]!
  expect(player.fenceSegments.map(({ edge }) => edge).sort()).toEqual(['H-0-0', ...far].sort())
  expect(player.pastures.map(pasture => pasture.tiles)).toEqual([[{ row: 2, col: 4 }]])
})
