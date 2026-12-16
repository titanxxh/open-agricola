import { afterEach, describe, expect, it } from 'vitest'
import { CWM099_PigWallow } from '../../shared/cards/classic/CWM/CWM099_PigWallow'
import type { GameState } from '../../shared/contract/types'
import { getOwnOrdinaryFenceReserveCount } from '../../shared/domain/supply-tokens'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playMinor } from './_helpers/card-regression-session'
import { assertUndoRestored, undoRuleSnapshot } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const PIG_WALLOW = CWM099_PigWallow.meta.id
const SINGLE_SPACE = { '0-2': ['H-0-2', 'H-1-2', 'V-0-2', 'V-0-3'], '1-3': ['H-1-3', 'H-2-3', 'V-1-3', 'V-1-4'] }

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

function setup(configure: (state: GameState) => void) {
  const session = createWorkSession({
    seed: 990,
    configure: (state) => {
      state.round = 5
      const player = state.players[0]!
      player.minorHand = [PIG_WALLOW]
      player.resources.wood = 0
      player.fields = [{ row: 0, col: 2, stacks: [] }]
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

function returnField(session: GameSession, position: string) {
  const offered = playMinor(session, PIG_WALLOW)
  expect(offered.ok, offered.error).toBe(true)
  expect(offered.interaction).toMatchObject({
    stateId: 'wait', playerIndex: 0, sourceCard: PIG_WALLOW,
    request: { kind: 'selection', selection: { kind: 'farm-position' } },
  })
  const returned = session.commitSelectionChoice(0, { positions: [position] })
  expect(returned.ok, returned.error).toBe(true)
  expect(returned.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'fence' } } })
  return returned
}

function fence(session: GameSession, edges: readonly string[]): SessionResponse {
  const response = session.commitSelectionChoice(0, { edges: [...edges] })
  expect(response.ok, response.error).toBe(true)
  return response
}

function offersPigWallow(session: GameSession): boolean {
  const played = playMinor(session, PIG_WALLOW)
  expect(played.ok, played.error).toBe(true)
  return !played.state.players[0]!.minorHand.includes(PIG_WALLOW)
}

describe('CWM099_PigWallow session', () => {
  it('returns a field on a left extension without dropping the coordinate sign', () => {
    const session = setup(state => {
      const player = state.players[0]!
      const tile = { row: 1, col: -1 }
      player.farmyardExtensions = [{ id: 'left', tiles: [tile, { row: 2, col: -1 }] }]
      player.fields.push({ ...tile, stacks: [] })
    })
    const returned = returnField(session, '1--1')
    expect(returned.state.players[0]!.fields).toEqual([{ row: 0, col: 2, stacks: [] }])
    expect(fence(session, SINGLE_SPACE['1-3']).ok).toBe(true)
  })

  it('retires only the food attached to the returned field, even when the site is reused', () => {
    const fallow = 'M095_FallowFields'
    const session = setup(state => {
      const player = state.players[0]!
      player.minorPlayed = [fallow]
      player.fields.push({ row: 0, col: 3, stacks: [] })
      player.farmyardSpaceStates = ['0-2', '0-3'].map(spaceKey => ({
        spaceKey, sourceCardId: fallow, kind: 'field-goods-token', resources: { food: 2 }, claimPolicy: 'when-sowed',
      }))
    })
    const returned = returnField(session, '0-2')
    expect(returned.state.players[0]!.farmyardSpaceStates).toMatchObject([{ spaceKey: '0-3', resources: { food: 2 } }])
    const fenced = fence(session, SINGLE_SPACE['0-2'])
    expect(fenced.state.players[0]!.farmyardSpaceStates).toMatchObject([{ spaceKey: '0-3' }])
    const undone = session.undoAction()
    expect(undone.ok).toBe(true)
    expect(undone.state.players[0]!.farmyardSpaceStates).toHaveLength(2)
  })

  it('returns the empty field, fences that space for free, and passes the card left', () => {
    const session = setup(() => {})
    const returned = returnField(session, '0-2')
    expect(returned.state.players[0]!.fields).toEqual([])

    const fenced = fence(session, SINGLE_SPACE['0-2'])
    const [owner, left] = fenced.state.players
    expect(owner!.pastures).toEqual([expect.objectContaining({ tiles: [{ row: 0, col: 2 }] })])
    expect(owner!.fenceSegments.map((segment) => segment.edge).sort()).toEqual([...SINGLE_SPACE['0-2']].sort())
    expect(getOwnOrdinaryFenceReserveCount(owner!)).toBe(11)
    expect(owner!.resources.wood).toBe(0)
    expect(owner!.minorPlayed).not.toContain(PIG_WALLOW)
    expect(owner!.minorHand).not.toContain(PIG_WALLOW)
    expect(left!.minorHand).toContain(PIG_WALLOW)
    expect(fenced.state.log.map((entry) => entry.key)).toContain('log.cardPassed')
    expect(fenced.state.events.filter((event) => event.type === 'farm.tilesRemoved')).toEqual([
      expect.objectContaining({ sourceCardId: PIG_WALLOW, removedTiles: [{ playerId: owner!.id, row: 0, col: 2, kind: 'field' }] }),
    ])
  })

  it('may fence a different space and leaves the returned space unused', () => {
    const session = setup(() => {})
    returnField(session, '0-2')
    const fenced = fence(session, SINGLE_SPACE['1-3'])
    const owner = fenced.state.players[0]!
    expect(owner.fields).toEqual([])
    expect(owner.pastures).toEqual([expect.objectContaining({ tiles: [{ row: 1, col: 3 }] })])
  })

  it('rejects a two-space pasture', () => {
    const session = setup(() => {})
    returnField(session, '0-2')
    const response = session.commitSelectionChoice(0, {
      edges: ['H-0-2', 'H-0-3', 'H-1-2', 'H-1-3', 'V-0-2', 'V-0-4'],
    })
    expect(response.ok).toBe(false)
    expect(session.getState().state.players[0]!.pastures).toEqual([])
  })

  it('cannot be played without an empty field, and offers only empty fields', () => {
    const sown = setup((state) => {
      state.players[0]!.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 3 }] }]
    })
    expect(offersPigWallow(sown)).toBe(false)
    expect(offersPigWallow(setup(() => {}))).toBe(true)

    const mixed = setup((state) => {
      state.players[0]!.fields = [
        { row: 0, col: 2, stacks: [] },
        { row: 0, col: 3, stacks: [{ kind: 'vegetable', remaining: 2 }] },
      ]
    })
    const offered = playMinor(mixed, PIG_WALLOW)
    expect(offered.interaction).toMatchObject({
      request: { selection: { selectablePositions: [{ row: 0, col: 2 }] } },
    })
  })

  it('cannot be played when the returned field could not be fenced for lack of fences', () => {
    const session = setup((state) => { state.players[0]!.supplyTokensConsumed = { fence: 15 } })
    expect(offersPigWallow(session)).toBe(false)
  })

  it('restores the field, fences and both hands on undo', () => {
    const session = setup(() => {})
    const before = undoRuleSnapshot(session.getState())
    returnField(session, '0-2')
    fence(session, SINGLE_SPACE['0-2'])
    assertUndoRestored(before, session.undoAction())
  })
})
