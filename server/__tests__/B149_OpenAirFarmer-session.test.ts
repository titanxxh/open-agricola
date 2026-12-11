import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome, workersAvailable } from '../../shared/domain/player'
import { stablesAction } from '../../shared/actions/effects/stables'
import { getAvailableStableSupplyCount } from '../../shared/domain/supply-tokens'
import type {
  ActionExecutionContext,
  ActionSpace,
  FenceSegment,
  GameState,
  PlayerState,
  Resource,
} from '../../shared/contract/types'

import '../../shared/cards/B/B149_OpenAirFarmer'
import '../../shared/cards/B/B030_WoodPalisades'
import '../../shared/cards/A/A116_WoodCutter'
import '../../shared/cards/A/A117_WoodCarrier'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit30Native from './_helpers/audit/ae-negative-30-native'

const CARD_ID = 'B149_OpenAirFarmer'

const TWO_CELL = [
  'H-0-1',
  'H-0-2',
  'H-1-1',
  'H-1-2',
  'V-0-1',
  'V-0-3',
]

const LEFT_EDGE_TWO_CELL_FENCES = [
  'H-1-0',
  'H-1-1',
  'V-0-2',
]

const LEFT_EDGE_TWO_CELL_PALISADES = [
  'H-0-0',
  'H-0-1',
  'V-0-0',
]

const ONE_CELL = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

const THREE_CELL = [
  'H-0-1',
  'H-0-2',
  'H-0-3',
  'H-1-1',
  'H-1-2',
  'H-1-3',
  'V-0-1',
  'V-0-4',
]

const TWO_SINGLE_PASTURES = [
  'H-0-1',
  'H-1-1',
  'V-0-1',
  'V-0-2',
  'H-0-3',
  'H-1-3',
  'V-0-3',
  'V-0-4',
]

const LOWER_TWO_CELL_FROM_EXISTING = [
  'H-2-1',
  'H-2-2',
  'V-1-1',
  'V-1-3',
]

const MODIFY_EXISTING_AND_CREATE_TWO = [
  'V-0-2',
  ...LOWER_TWO_CELL_FROM_EXISTING,
]

const stableSpace = {
  id: 'farm-expansion',
  type: 'farm-expansion',
} as unknown as ActionSpace

type SetupOptions = {
  wood?: number
  existingPasture?: boolean
  woodPalisades?: boolean
}

const ownFence = (player: PlayerState, edge: string): FenceSegment => ({
  edge,
  type: 'fence',
  source: { kind: 'own', ownerPlayerId: player.id },
})

const setup = (options: SetupOptions = {}) => {
  const session = new GameSession(1, undefined, { playerCount: 4 })
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 1
  state.roundPhase = 'work'

  const player = state.players[0]!
  state.players.forEach((candidate) => {
    setWorkersAtHome(state, candidate, 2)
    candidate.occupationHand = ['__test_placeholder__']
    candidate.minorHand = ['__test_placeholder__']
  })
  player.resources = {
    ...player.resources,
    wood: options.wood ?? 2,
    food: 0,
  }
  player.rooms = 2
  player.roomTiles = [
    { row: 2, col: 0 },
    { row: 2, col: 1 },
  ]
  player.occupationHand = [CARD_ID]
  player.occupationPlayed = []
  player.minorPlayed = options.woodPalisades ? ['B030_WoodPalisades'] : []

  if (options.existingPasture) {
    player.fenceSegments = TWO_CELL.map((edge) => ownFence(player, edge))
    player.pastures = [
      {
        id: 'pasture-1',
        size: 2,
        tiles: [
          { row: 0, col: 1 },
          { row: 0, col: 2 },
        ],
        stables: 0,
        animalType: null,
        animalCount: 0,
      },
    ]
  }

  session.loadState(state)
  return session
}

const clone = <T>(value: T): T => structuredClone(value)

const expectFarmSelect = (
  resp: SessionResponse,
  expected?: SessionResponse['interaction'],
) => {
  expect(resp.interaction.stateId).toBe('wait')
  if (resp.interaction.stateId !== 'wait') return
  expect(resp.interaction.playerIndex).toBe(0)
  expect(resp.interaction.sourceCard).toBe(CARD_ID)
  expect(resp.interaction.promptKey).toBe('ui.interactionFenceSelect')
  expect(resp.interaction.request.kind).toBe('farm-select')
  expect(resp.interaction.request.farm?.farmType).toBe('fence')
  if (expected) {
    expect(resp.interaction).toEqual(expected)
  }
}

const playB149 = (session: GameSession) => {
  let resp = session.takeAction(0, 'lessons')
  expect(resp.ok).toBe(true)
  if (resp.interaction.stateId === 'wait') {
    const option = resp.interaction.request.options?.find((entry) => entry.value === CARD_ID)
    if (option) {
      resp = session.resolveChoice(0, option.value)
    }
  }
  expect(resp.ok).toBe(true)
  return resp
}

const playB149ToFencing = (session: GameSession) => {
  const resp = playB149(session)
  expectFarmSelect(resp)
  return resp
}

const snapshotPending = (state: GameState) => {
  const player = state.players[0]!
  return {
    resources: clone(player.resources),
    supplyTokensConsumed: clone(player.supplyTokensConsumed),
    fenceSegments: clone(player.fenceSegments),
    pastures: clone(player.pastures),
    occupationPlayed: clone(player.occupationPlayed),
    events: clone(state.events),
    log: clone(state.log),
  }
}

const expectPendingSnapshot = (
  state: GameState,
  before: ReturnType<typeof snapshotPending>,
) => {
  const player = state.players[0]!
  expect(player.resources).toEqual(before.resources)
  expect(player.supplyTokensConsumed).toEqual(before.supplyTokensConsumed)
  expect(player.fenceSegments).toEqual(before.fenceSegments)
  expect(player.pastures).toEqual(before.pastures)
  expect(player.occupationPlayed).toEqual(before.occupationPlayed)
  expect(state.events).toEqual(before.events)
  expect(state.log).toEqual(before.log)
}

const fencingPayments = (state: GameState) =>
  state.events.filter((event) => {
    const payment = event as { type?: string; paymentFor?: string; resources?: Partial<Resource> }
    return payment.type === 'resource.paid' && payment.paymentFor === 'fencing'
  })

const paidWoodEvents = (state: GameState) =>
  state.events.filter((event) => {
    const payment = event as { type?: string; resources?: Partial<Resource> }
    return payment.type === 'resource.paid' && (payment.resources?.wood ?? 0) > 0
  })

const snapshotRuleAction = (session: GameSession) => {
  const response = session.getState()
  const state = response.state
  const player = state.players[0]!
  return {
    resources: clone(player.resources),
    supplyTokensConsumed: clone(player.supplyTokensConsumed),
    fenceSegments: clone(player.fenceSegments),
    pastures: clone(player.pastures),
    occupationHand: clone(player.occupationHand),
    occupationPlayed: clone(player.occupationPlayed),
    workersAvailable: workersAvailable(state, player),
    lessonsTakenBy: clone(state.actionSpaces.find((space) => space.id === 'lessons')?.takenBy),
    events: clone(state.events),
    log: clone(state.log),
    scores: clone(response.scores),
  }
}

const expectRuleActionSnapshot = (
  response: SessionResponse,
  before: ReturnType<typeof snapshotRuleAction>,
) => {
  const state = response.state
  const player = state.players[0]!
  expect(player.resources).toEqual(before.resources)
  expect(player.supplyTokensConsumed).toEqual(before.supplyTokensConsumed)
  expect(player.fenceSegments).toEqual(before.fenceSegments)
  expect(player.pastures).toEqual(before.pastures)
  expect(player.occupationHand).toEqual(before.occupationHand)
  expect(player.occupationPlayed).toEqual(before.occupationPlayed)
  expect(workersAvailable(state, player)).toBe(before.workersAvailable)
  expect(state.actionSpaces.find((space) => space.id === 'lessons')?.takenBy).toEqual(before.lessonsTakenBy)
  expect(state.events).toEqual(before.events)
  expect(state.log).toEqual(before.log)
  expect(response.scores).toEqual(before.scores)
}

const OTHER_OCCUPATIONS = ['A116_WoodCutter', 'A117_WoodCarrier']

const occupationOptions = (response: SessionResponse) =>
  response.interaction.stateId === 'wait'
    ? (response.interaction.request.options ?? []).map((option) => option.value)
    : []

const expectB149Refused = (session: GameSession) => {
  assertRejectedUnchanged(session, () => session.takeAction(0, 'lessons'))

  const state = session.getState().state
  state.players[0]!.occupationHand = [CARD_ID, ...OTHER_OCCUPATIONS]
  state.players[0]!.resources.food = 2
  session.loadState(state)
  const offered = session.takeAction(0, 'lessons')
  expect(offered.ok, offered.error).toBe(true)
  expect(occupationOptions(offered)).toEqual(expect.arrayContaining(OTHER_OCCUPATIONS))
  expect(occupationOptions(offered)).not.toContain(CARD_ID)
  assertRejectedUnchanged(session, () => session.resolveChoice(0, CARD_ID))
  const player = session.getState().state.players[0]!
  expect(player.occupationHand).toContain(CARD_ID)
  expect(player.occupationPlayed).not.toContain(CARD_ID)
  expect(player.supplyTokensConsumed?.stable ?? 0).toBe(0)
  expect(player.fenceSegments).toHaveLength(0)
  return player
}

describe('B149 Open Air Farmer session', () => {
  it('playing B149 consumes three stable supply tokens but no wood before fencing', () => {
    const session = setup({ wood: 2 })
    const resp = playB149ToFencing(session)
    const player = resp.state.players[0]!

    expect(player.occupationPlayed).toContain(CARD_ID)
    expect(player.supplyTokensConsumed?.stable).toBe(3)
    expect(player.stableTiles).toHaveLength(0)
    expect(player.resources.wood).toBe(2)
    expect(paidWoodEvents(resp.state)).toHaveLength(0)
  })

  it('valid fencing pays exactly two wood once and builds one size-two pasture', () => {
    const session = setup({ wood: 2 })
    playB149ToFencing(session)

    const resp = session.commitSelectionChoice(0, {
      edges: TWO_CELL,
      palisadeEdges: [],
    })

    expect(resp.ok).toBe(true)
    const player = resp.state.players[0]!
    expect(player.resources.wood).toBe(0)
    expect(player.supplyTokensConsumed?.stable).toBe(3)
    expect(player.fenceSegments).toHaveLength(6)
    expect(player.pastures).toHaveLength(1)
    expect(player.pastures[0]?.tiles).toHaveLength(2)
    expect(fencingPayments(resp.state)).toEqual([
      expect.objectContaining({
        resources: { wood: 2 },
      }),
    ])
  })

  it('undoes a successful fence step and then the complete B149 rule action', () => {
    const session = setup({ wood: 2 })
    const before = snapshotRuleAction(session)
    playB149ToFencing(session)

    const committed = session.commitSelectionChoice(0, {
      edges: TWO_CELL,
      palisadeEdges: [],
    })
    expect(committed.ok).toBe(true)
    expect(committed.state.players[0]!.resources.wood).toBe(0)
    expect(committed.state.players[0]!.fenceSegments).toHaveLength(6)
    expect(committed.state.players[0]!.pastures).toHaveLength(1)

    const undoStep = session.undoStep()
    expect(undoStep.ok).toBe(true)
    expectFarmSelect(undoStep)
    expect(undoStep.state.players[0]!.resources.wood).toBe(2)
    expect(undoStep.state.players[0]!.supplyTokensConsumed?.stable).toBe(3)
    expect(undoStep.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(undoStep.state.players[0]!.pastures).toHaveLength(0)

    const undoAction = session.undoAction()
    expect(undoAction.ok).toBe(true)
    expectRuleActionSnapshot(undoAction, before)
  })

  it('invalid fencing does not consume fixed wood and the pending can still complete once', () => {
    const session = setup({ wood: 2 })
    const pending = playB149ToFencing(session)
    const beforeInteraction = clone(pending.interaction)
    const before = snapshotPending(session.getState().state)

    const invalid = session.commitSelectionChoice(0, {
      edges: ONE_CELL,
      palisadeEdges: [],
    })

    expect(invalid.ok).toBe(false)
    expectFarmSelect(invalid, beforeInteraction)
    expectPendingSnapshot(invalid.state, before)

    const valid = session.commitSelectionChoice(0, {
      edges: TWO_CELL,
      palisadeEdges: [],
    })

    expect(valid.ok).toBe(true)
    expect(valid.state.players[0]!.resources.wood).toBe(0)
    expect(fencingPayments(valid.state)).toHaveLength(1)
  })

  it('rejects a B30 palisade when six ordinary fences already fill the B149 limit', () => {
    const session = setup({ wood: 4, woodPalisades: true })
    const pending = playB149ToFencing(session)
    const beforeInteraction = clone(pending.interaction)
    const before = snapshotPending(session.getState().state)

    const resp = session.commitSelectionChoice(0, {
      edges: TWO_CELL,
      palisadeEdges: ['H-0-0'],
    })

    expect(resp.ok).toBe(false)
    expectFarmSelect(resp, beforeInteraction)
    expectPendingSnapshot(resp.state, before)
  })

  it('can use B30 palisades to complete B149 when only three ordinary fence tokens remain', () => {
    const session = setup({ wood: 8, woodPalisades: true })
    const state = session.getState().state
    const player = state.players[0]!
    player.supplyTokensConsumed = { fence: 12 }
    session.loadState(state)

    playB149ToFencing(session)

    const resp = session.commitSelectionChoice(0, {
      edges: LEFT_EDGE_TWO_CELL_FENCES,
      palisadeEdges: LEFT_EDGE_TWO_CELL_PALISADES,
    })

    expect(resp.ok).toBe(true)
    const updated = resp.state.players[0]!
    expect(updated.supplyTokensConsumed?.stable).toBe(3)
    expect(updated.resources.wood).toBe(0)
    expect(updated.fenceSegments).toHaveLength(6)
    expect(updated.fenceSegments.filter((segment) => segment.type === 'fence')).toHaveLength(3)
    expect(updated.fenceSegments.filter((segment) => segment.type === 'palisade')).toHaveLength(3)
  })

  it('refuses B149 when only two ordinary fence tokens remain, even with B30 palisades', () => {
    const session = setup({ wood: 20, woodPalisades: true })
    const state = session.getState().state
    const player = state.players[0]!
    player.supplyTokensConsumed = { fence: 13 }
    session.loadState(state)

    expect(expectB149Refused(session).supplyTokensConsumed?.fence).toBe(13)
  })

  it('offers B149 when B30 palisades make up for the missing ordinary fences', () => {
    const session = setup({ wood: 8, woodPalisades: true })
    const state = session.getState().state
    state.players[0]!.supplyTokensConsumed = { fence: 12 }
    session.loadState(state)

    const resp = playB149ToFencing(session)
    expect(resp.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(resp.state.players[0]!.supplyTokensConsumed?.stable).toBe(3)
  })

  it('lets B149 through when only the B30 palisade wood is short, and the fence step blocks until undo', () => {
    const session = setup({ wood: 2, woodPalisades: true })
    const state = session.getState().state
    state.players[0]!.supplyTokensConsumed = { fence: 12 }
    session.loadState(state)
    const before = snapshotRuleAction(session)

    const blocked = session.takeAction(0, 'lessons')
    expect(blocked.ok, blocked.error).toBe(true)
    expect(blocked.interaction.stateId === 'wait' && blocked.interaction.request).toEqual({ kind: 'engine-blocked', actionId: 'fence' })
    expect(blocked.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(blocked.state.players[0]!.resources.wood).toBe(2)

    const undone = session.undoAction(0)
    expect(undone.ok, undone.error).toBe(true)
    expectRuleActionSnapshot(undone, before)
  })

  it('refuses B149 when three ordinary fence tokens remain without B30 palisades', () => {
    const session = setup({ wood: 8 })
    const state = session.getState().state
    state.players[0]!.supplyTokensConsumed = { fence: 12 }
    session.loadState(state)

    expectB149Refused(session)
  })

  it('cancel does not consume fixed wood or complete the onBuy fencing sequence', () => {
    const session = setup({ wood: 2 })
    const pending = playB149ToFencing(session)
    const beforeInteraction = clone(pending.interaction)
    const before = snapshotPending(session.getState().state)

    const cancel = session.commitSelectionChoice(0, { cancel: true })

    expect(cancel.ok).toBe(false)
    expect(cancel.error).toBe('action cancel is not allowed')
    expectFarmSelect(cancel, beforeInteraction)
    expectPendingSnapshot(cancel.state, before)
  })

  it.each([
    ['size-one pasture', ONE_CELL],
    ['size-three pasture', THREE_CELL],
    ['multiple new pastures', TWO_SINGLE_PASTURES],
  ])('%s fails recoverably without consuming fixed wood', (_name, edges) => {
    const session = setup({ wood: 2 })
    const pending = playB149ToFencing(session)
    const beforeInteraction = clone(pending.interaction)
    const before = snapshotPending(session.getState().state)

    const resp = session.commitSelectionChoice(0, {
      edges,
      palisadeEdges: [],
    })

    expect(resp.ok).toBe(false)
    expectFarmSelect(resp, beforeInteraction)
    expectPendingSnapshot(resp.state, before)
  })

  it('modifying an existing pasture while creating one new pasture fails recoverably', () => {
    const session = setup({ wood: 2, existingPasture: true })
    const pending = playB149ToFencing(session)
    const beforeInteraction = clone(pending.interaction)
    const before = snapshotPending(session.getState().state)

    const resp = session.commitSelectionChoice(0, {
      edges: MODIFY_EXISTING_AND_CREATE_TWO,
      palisadeEdges: [],
    })

    expect(resp.ok).toBe(false)
    expectFarmSelect(resp, beforeInteraction)
    expectPendingSnapshot(resp.state, before)
  })

  it('after B149 only one normal stable remains buildable', () => {
    const session = setup({ wood: 4 })
    playB149ToFencing(session)
    const resp = session.commitSelectionChoice(0, {
      edges: TWO_CELL,
      palisadeEdges: [],
    })
    expect(resp.ok).toBe(true)

    const state = resp.state
    const player = state.players[0]!
    expect(session.withCtx(() => getAvailableStableSupplyCount(state, player))).toBe(1)

    const stableResult = session.withCtx(() => stablesAction.execute({
      actionHooks: session.actionHooks,
      state,
      player,
      space: stableSpace,
    } as ActionExecutionContext))

    expect(stableResult.type).toBe('request')
    if (stableResult.type !== 'request') return
    expect(stableResult.request.kind).toBe('farm-select')
    if (stableResult.request.kind !== 'farm-select') return
    expect(stableResult.request.farm.maxSelections).toBe(1)
  })

  it('refuses B149 when fewer than three stable supply tokens remain', () => {
    const session = setup({ wood: 2 })
    const state = session.getState().state
    const player = state.players[0]!
    player.stableTiles = [
      { row: 0, col: 4 },
      { row: 1, col: 4 },
      { row: 2, col: 4 },
    ]
    session.loadState(state)

    const updated = expectB149Refused(session)
    expect(session.withCtx(() => getAvailableStableSupplyCount(session.getState().state, updated))).toBe(1)
    expect(updated.resources.wood).toBe(2)
  })

  it('refuses B149 when its fixed wood cannot be paid', () => {
    const session = setup({ wood: 1 })

    const player = expectB149Refused(session)
    expect(player.resources.wood).toBe(1)
    expect(player.pastures).toHaveLength(0)
    expect(fencingPayments(session.getState().state)).toHaveLength(0)
  })

  it('refuses B149 when no size-two pasture can be built', () => {
    const session = setup({ wood: 2 })
    const state = session.getState().state
    const player = state.players[0]!
    player.fields = Array.from({ length: 3 }, (_, row) =>
      Array.from({ length: 5 }, (_, col) => ({ row, col, stacks: [] })),
    ).flat().filter(({ row, col }) => row !== 2 || col > 1)
    session.loadState(state)

    const updated = expectB149Refused(session)
    expect(updated.fields).toHaveLength(13)
    expect(updated.pastures).toHaveLength(0)
  })
})

describe('ae-negative-30-native', () => {
  const { sessions, twoCell, commands, ok, save, make, select, play, take, opts, res } = audit30Native
  afterEach(() => { sessions.splice(0).forEach(s => s.dispose()); commands.splice(0); });
  it('B149 N1 real purchase removes three finite stables and fences exactly two cells for two wood', () => { const s = make('B149_OpenAirFarmer', st => { st.players[0]!.resources.wood = 2; }, false), p = play(s, 'B149_OpenAirFarmer'); assert.equal(s.withCtx(() => getAvailableStableSupplyCount(p.state, p.state.players[0]!)), 1); res(p, { wood: 2 }); const r = select(s, 0, { edges: twoCell, palisadeEdges: [] }); res(r, { wood: 0 }); assert.equal(r.state.players[0]!.pastures.length, 1); assert.equal(r.state.players[0]!.pastures[0]!.tiles.length, 2); assert.equal(r.state.players[0]!.fenceSegments.length, 6); save('B149-N1', { p, r }); });
  it('B149 N2 wrong pasture size and cancellation reject before the legal fence plan', () => { const s = make('B149_OpenAirFarmer', st => { st.players[0]!.resources.wood = 2; }, false), p = play(s, 'B149_OpenAirFarmer'); const bad = assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'], palisadeEdges: [] })), large = assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { edges: ['H-0-1', 'H-0-2', 'H-0-3', 'H-1-1', 'H-1-2', 'H-1-3', 'V-0-1', 'V-0-4'], palisadeEdges: [] })), cancel = assertRejectedUnchanged(s, () => s.commitSelectionChoice(0, { cancel: true })), r = select(s, 0, { edges: twoCell, palisadeEdges: [] }); res(r, { wood: 0 }); save('B149-N2', { p, bad, large, cancel, r }); });
  it('B149 N3 stable or wood shortage keeps B149 out of Lessons and refuses a direct play', () => { for (const mode of ['stable', 'wood']) {
      const s = make('B149_OpenAirFarmer', st => { st.players[0]!.resources.wood = mode === 'wood' ? 1 : 2; if (mode === 'stable')
          st.players[0]!.stableTiles = [{ row: 0, col: 3 }, { row: 0, col: 4 }]; }, false), before = ok(s.getState()), p = take(s, 0, 'lessons');
      assert.ok(!opts(p).some(o => o.value === 'B149_OpenAirFarmer'));
      const refused = assertRejectedUnchanged(s, () => s.resolveChoice(0, 'B149_OpenAirFarmer'));
      assert.deepEqual(refused.state.players[0]!.resources, p.state.players[0]!.resources);
      assert.deepEqual(refused.state.players[0]!.stableTiles, before.state.players[0]!.stableTiles);
      assert.ok(refused.state.players[0]!.occupationHand.includes('B149_OpenAirFarmer'));
      assert.equal(refused.state.players[0]!.supplyTokensConsumed?.stable ?? 0, 0);
      save(`B149-N3-${mode}`, { before, p, refused });
  } });
})
