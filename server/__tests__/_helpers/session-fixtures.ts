import assert from 'node:assert/strict'
import { GameSession, type SessionResponse } from '../../game/authoritative-session'
import type { ActionFlow, GameState, InteractionRequest } from '../../../shared/contract/types'
import type { CustomCardData } from '../../../shared/cards/session-card-context'
import { requireActiveCardRegistry } from '../../../shared/cards/active-registry'
import type { CardImpl } from '../../../shared/cards/registry'
import { emptyResources } from '../../../shared/contract/state-constants'
import { markAllWorkersUsed } from '../../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../../shared/session/serialization'
import { createInitialState, type InitialStateOptions } from '../../../shared/session/state-bootstrap'
import { stabilizeRandomHands } from './stabilize-random-hands'

type FixtureOptions = {
  options?: InitialStateOptions
  customCards?: CustomCardData[]
}

export function loadTestCardImpls<T extends GameSession>(session: T, impls: Record<string, CardImpl>): T {
  session.withCtx(() => {
    const registry = requireActiveCardRegistry('loadTestCardImpls')
    for (const [cardId, impl] of Object.entries(impls)) registry.loadImpl(cardId, impl)
  })
  return session
}

export type SessionFixtureExpectation = {
  phase: GameState['phase']
  roundPhase: GameState['roundPhase']
  interaction: {
    stateId: SessionResponse['interaction']['stateId']
    kind?: InteractionRequest['kind']
    playerIndex?: number
  }
  hands?: Array<{ minorHand: string[]; occupationHand: string[] }>
}

const handsOf = (state: GameState) => state.players.map(({ minorHand, occupationHand }) => ({
  minorHand: [...minorHand], occupationHand: [...occupationHand],
}))

export function assertSessionFixture(session: GameSession, expected: SessionFixtureExpectation): void {
  const response = session.getState()
  assert.equal(response.ok, true, response.error)
  assert.equal(response.state.phase, expected.phase, 'Unexpected fixture phase')
  assert.equal(response.state.roundPhase, expected.roundPhase, 'Unexpected fixture round phase')
  assert.equal(response.interaction.stateId, expected.interaction.stateId, 'Unexpected fixture interaction')
  if (expected.interaction.kind !== undefined) {
    assert.equal(response.interaction.stateId, 'wait', 'Only waiting fixtures have a request')
    assert.ok(response.interaction.stateId === 'wait')
    assert.equal(response.interaction.request.kind, expected.interaction.kind, 'Unexpected fixture request')
  }
  if (expected.interaction.playerIndex !== undefined) {
    assert.ok(response.interaction.stateId === 'wait', 'Only waiting fixtures have an interaction actor')
    assert.equal(response.interaction.playerIndex, expected.interaction.playerIndex, 'Unexpected fixture actor')
  }
  if (expected.hands) assert.deepEqual(handsOf(response.state), expected.hands, 'Fixture hands changed during loading')
}

const fixedOptions = (options: InitialStateOptions = {}): InitialStateOptions => {
  const ordinaryCardDeckSeed = options.ordinaryCardDeckSeed ?? 42
  const parentSelectionSeed = options.parentSelectionSeed ?? 42
  assert.ok(Number.isFinite(ordinaryCardDeckSeed) && Number.isFinite(parentSelectionSeed),
    'Deterministic fixtures require finite deck and parent seeds')
  return { playerCount: 2, ...options, ordinaryCardDeckSeed, parentSelectionSeed }
}

export function createOpeningSession({
  seed, options, customCards, expected,
}: FixtureOptions & { seed: number | 'random'; expected: SessionFixtureExpectation }): GameSession {
  assert.ok(seed === 'random' || Number.isFinite(seed), 'Choose a finite seed or explicitly use random')
  const session = new GameSession(seed === 'random' ? undefined : seed, customCards,
    seed === 'random' ? { playerCount: 2, ...options } : fixedOptions(options))
  try {
    assert.equal(session.state.players.length, options?.playerCount ?? 2)
    assertSessionFixture(session, expected)
    return session
  } catch (error) {
    session.dispose()
    throw error
  }
}

type RoundSpaceState = Pick<GameState, 'round' | 'roundActionOrder'> & {
  actionSpaces: readonly { id: string; roundAvailable: number }[]
}

export function revealRoundSpaces(state: RoundSpaceState, ...spaceIds: string[]): void {
  const order = state.roundActionOrder
  for (const spaceId of spaceIds) {
    const index = order.indexOf(spaceId)
    if (index === -1) {
      const space = state.actionSpaces.find((entry) => entry.id === spaceId)
      assert.ok(!space || space.roundAvailable <= state.round, `${spaceId} opens in round ${space?.roundAvailable}; raise state.round instead`)
      continue
    }
    if (index < state.round) continue
    const open = Array.from({ length: Math.min(state.round, order.length) }, (_, slot) => slot).reverse()
    const slot = open.find((candidate) => order[candidate] === null)
      ?? open.find((candidate) => !spaceIds.includes(order[candidate] ?? ''))
    assert.ok(slot !== undefined, `no open round slot left for ${spaceId} in round ${state.round}`)
    order[index] = order[slot]!
    order[slot] = spaceId
  }
}

export function createWorkSession({
  seed = 42, options, customCards, cardImpls, configure,
}: FixtureOptions & { seed?: number; cardImpls?: Record<string, CardImpl>; configure?: (state: GameState) => void } = {}): GameSession {
  assert.ok(Number.isFinite(seed), 'Work fixtures require a finite seed')
  assert.ok(!options?.enableParentCards, 'Use createOpeningSession for parent setup')
  const state = createInitialState(seed, fixedOptions(options))
  assert.equal(state.phase, 'playing', 'Use createOpeningSession for draft or parent selection')
  stabilizeRandomHands(state.players)
  configure?.(state)
  assert.equal(state.phase, 'playing', 'Work fixtures must start in playing')
  assert.equal(state.roundPhase, 'work', 'Work fixtures must start in work')
  assert.equal(state.draft, null, 'Work fixtures cannot contain an unfinished draft')
  assert.equal(state.parentSelection, null, 'Work fixtures cannot contain unfinished parent selection')
  for (const player of state.players) {
    assert.ok(player.minorHand.length && player.occupationHand.length,
      'Use __test_placeholder__ for irrelevant hands; empty hands are re-dealt')
  }
  const expectedHands = handsOf(state)
  const session = new GameSession(state, customCards)
  try {
    if (cardImpls) loadTestCardImpls(session, cardImpls)
    session.loadState(state)
    assert.equal(session.state.players.length, options?.playerCount ?? 2)
    assertSessionFixture(session, {
      phase: 'playing', roundPhase: 'work', interaction: { stateId: 'idle' }, hands: expectedHands,
    })
    return session
  } catch (error) {
    session.dispose()
    throw error
  }
}

export function forkSession(session: GameSession, prepare?: (fork: GameSession) => void): GameSession {
  const saved = JSON.parse(JSON.stringify(session.withCtx(() => serializeSessionSnapshot(session.state, session))))
  const fork = new GameSession(rehydrateState(saved))
  prepare?.(fork)
  return fork
}

export type StageFlow = (cardId: string, playerIds: string[]) => ActionFlow

export const returnHomeStageCardId = (seat: number) => `TEST_ReturnHomeStage_${seat}`

export function registerReturnHomeStageCards(session: GameSession, flows: ReadonlyArray<StageFlow | null>): GameSession {
  const playerIds = session.state.players.map(player => player.id)
  session.withCtx(() => {
    const registry = requireActiveCardRegistry('return-home stage fixture')
    flows.forEach((flow, seat) => {
      if (flow) registry.setEffect({ id: returnHomeStageCardId(seat), onBeforeReturnHome: () => flow(returnHomeStageCardId(seat), playerIds) })
    })
  })
  return session
}

export function createReturnHomeStageSession(flows: ReadonlyArray<StageFlow | null>): GameSession {
  const session = createWorkSession({ seed: 42, options: { playerCount: flows.length }, configure: state => {
    state.players.forEach((player, seat) => {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
      player.occupationPlayed = flows[seat] ? [returnHomeStageCardId(seat)] : []
      player.minorPlayed = []
      player.improvements = []
      player.cardStates = {}
      markAllWorkersUsed(state, player)
    })
  } })
  return registerReturnHomeStageCards(session, flows)
}

export function createMoorHarvestSession({ startPlayer = 0, grain = [0, 0], wood = [0, 0] }: {
  startPlayer?: number
  grain?: number[]
  wood?: number[]
} = {}): GameSession {
  return createWorkSession({
    seed: 5401,
    options: { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true },
    configure: state => {
      state.round = 4
      for (const space of state.actionSpaces) space.takenBy = []
      state.players.forEach((player, seat) => {
        player.resources = { ...emptyResources, food: grain[seat] ? 3 : 4, fuel: 2, grain: grain[seat] ?? 0, wood: wood[seat] ?? 0 }
        player.improvements = []
        player.minorPlayed = []
        player.occupationPlayed = []
        player.cardStates = {}
        player.fields = []
        player.pastures = []
        player.farmTerrain = []
        player.sickWorkerIds = []
        player.startPlayer = seat === startPlayer
      })
    },
  })
}

export function startHarvestRoundEnd(session: GameSession): SessionResponse {
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return session.performRoundEnd()
}
