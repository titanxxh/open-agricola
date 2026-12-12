import { afterEach, describe, expect, it } from 'vitest'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import type { ActionChoiceOption, ActionDefinition, ActionFlow, GameState, PlayerState } from '../../shared/contract/types'
import { emptyResources } from '../../shared/contract/state-constants'
import { setWorkersAtHome } from '../../shared/domain/player'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { order } from './_helpers/audit/ae-negative-33-native'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CRIER = 'E167_DairyCrier'
const ARTIST = 'A158_CulinaryArtist'
const HAMMER = 'D014_HammerCrusher'
const FIREPLACE = 'Major_Fireplace1'
const PLAYED = ['A134_FullFarmer', 'A121_ClayPuncher']
const DESK_FOOD = { C028_TeachersDesk: 1, D028_WritingDesk: 2 } as const
type Desk = keyof typeof DESK_FOOD
type Reward = 'food' | 'sheep' | 'skip'
type Configure = (state: GameState, actor: PlayerState) => void

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function game(desk: Desk, actor = 0, configure?: Configure) {
  const session = createWorkSession({ seed: 4233, options: { playerCount: 4 }, configure(state) {
    state.round = 8
    state.roundActionOrder = [...order]
    state.currentPlayerIndex = actor
    state.players.forEach((player, seat) => {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = seat === actor ? [CRIER, ARTIST] : ['__test_placeholder__']
      player.minorPlayed = seat === actor ? [desk] : []
      player.occupationPlayed = seat === actor ? [...PLAYED] : []
      player.improvements = []
      player.cardStates = {}
      player.resources = { ...emptyResources, food: seat === actor ? DESK_FOOD[desk] : 0 }
      player.pastures = [{ id: `pasture-${player.id}`, tiles: [{ row: 0, col: 2 }], animalType: null, animalCount: 0 }]
      player.fenceSegments = ['H-0-2', 'H-1-2', 'V-0-2', 'V-0-3'].map(edge => ({ edge, type: 'fence', source: { kind: 'own', ownerPlayerId: player.id } }))
      setWorkersAtHome(state, player, 2)
    })
    configure?.(state, state.players[actor]!)
  } })
  sessions.push(session)
  return session
}

const hammer = (stone: number): Configure => (_state, actor) => {
  actor.houseType = 'clay'
  actor.minorPlayed.push(HAMMER)
  Object.assign(actor.resources, { clay: 3, reed: 2, stone })
}

const scopes = (session: GameSession) => session.createSessionPrivateCursor().provisionalContinuationScopes
const scopeFacts = (session: GameSession) => scopes(session).map(({ hostNodeId, guarded }) => ({ hostNodeId, guarded }))
const table = (response: SessionResponse): unknown => JSON.parse(JSON.stringify({ players: response.state.players, spaces: response.state.actionSpaces }))
const food = (response: SessionResponse) => response.state.players.map(player => player.resources.food)
const rollbacks = (response: SessionResponse) => response.state.log.filter(entry => entry.key === 'log.provisionalContinuationRollback').length

function waiting(response: SessionResponse) {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait') throw new Error(`expected a prompt, got ${response.interaction.stateId}`)
  return response.interaction
}

function pick(session: GameSession, response: SessionResponse, wanted: (option: ActionChoiceOption) => boolean) {
  const interaction = waiting(response)
  const option = getChoiceOptions(response).find(wanted)
  if (!option) throw new Error(`missing option in ${JSON.stringify(interaction.request)}`)
  return session.resolveChoice(interaction.playerIndex, option.value)
}

const accept = (session: GameSession, response: SessionResponse) => pick(session, response, option => !option.value.startsWith('__'))
const playCrier = (session: GameSession, response: SessionResponse) => pick(session, response, option => option.value === CRIER)

function offerOccupation(session: GameSession, actor: number, space: string, desk: Desk) {
  const offered = session.takeAction(actor, space)
  expect(waiting(offered)).toMatchObject({ playerIndex: actor, sourceCard: desk })
  const occupation = accept(session, offered)
  expect(waiting(occupation)).toMatchObject({ playerIndex: actor, promptKey: 'ui.interactionChooseOccupation' })
  return occupation
}

function reward(session: GameSession, response: SessionResponse, choice: Reward) {
  expect(waiting(response)).toMatchObject({ promptKey: 'ui.interactionDairyCrierChoice', sourceCard: CRIER })
  return pick(session, response, option => choice === 'skip'
    ? option.value === '__skip__'
    : (option.effectPreview as { resourcesGained?: Record<string, number> } | undefined)?.resourcesGained?.[choice] === 2)
}

function answerAll(session: GameSession, first: SessionResponse, actor: number, choice: Reward) {
  let response = first
  for (let step = 0; step < 16; step++) {
    const interaction = waiting(response)
    const request = interaction.request
    if (request.kind === 'animal-reorg') {
      expect(interaction.playerIndex).toBe(actor)
      return response
    }
    if (request.kind === 'confirm-player-switch') {
      response = session.resolveChoice(request.fromPlayerIndex, 'confirm')
      expect(session.undoStep()).toMatchObject({ ok: false })
      expect(session.undoAction()).toMatchObject({ ok: false })
    } else response = reward(session, response, interaction.playerIndex === actor ? choice : 'food')
  }
  throw new Error('expected the animal placement')
}

function reorganization(response: SessionResponse) {
  const interaction = waiting(response)
  if (interaction.request.kind !== 'animal-reorg') throw new Error('expected an animal placement')
  return { interaction, request: interaction.request }
}

function place(session: GameSession, response: SessionResponse, cattleIn?: 'pasture' | 'house') {
  const { interaction, request } = reorganization(response)
  const zones = cattleIn === undefined ? request.zones : request.zones.map(zone => zone.zoneType === cattleIn
    ? { ...zone, animalType: 'cattle' as const, animalCount: 1 }
    : { ...zone, animalType: null, animalCount: 0 })
  return session.resolveChoice(interaction.playerIndex, 'confirm', { zones })
}

function cook(session: GameSession, response: SessionResponse, seat: number) {
  const { interaction, request } = reorganization(response)
  const recipe = request.reserveCooking?.catalog.find(entry => entry.sourceId === FIREPLACE)
  if (!recipe) throw new Error('missing Fireplace recipe')
  return session.resolveChoice(seat, 'cook-reserve', {
    zones: request.zones.map(zone => ({ ...zone, animalType: null, animalCount: 0 })), requestKey: interaction.requestKey,
    exchanges: [{ sourceId: recipe.sourceId, exchangeIndex: recipe.exchangeIndex, count: 1 }],
  })
}

function finish(session: GameSession, first: SessionResponse) {
  let response = first
  for (let step = 0; step < 8; step++) {
    const interaction = waiting(response)
    if (interaction.request.kind !== 'confirm-player-switch') return response
    response = session.resolveChoice(interaction.request.fromPlayerIndex, 'confirm')
  }
  throw new Error('expected the hand-offs to end')
}

function reload(session: GameSession, rewrite?: (snapshot: ReturnType<typeof serializeSessionSnapshot>) => void) {
  const snapshot = JSON.parse(JSON.stringify(serializeSessionSnapshot(session.state, session)))
  rewrite?.(snapshot)
  const restored = new GameSession(rehydrateState(snapshot))
  sessions.push(restored)
  expect(restored.getState().interaction).toEqual(session.getState().interaction)
  return restored
}

function stripNewCursorFields(value: unknown): void {
  if (Array.isArray(value)) return value.forEach(stripNewCursorFields)
  if (!value || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  for (const key of ['continuationHostId', 'provisionalScopeIds', 'publishedObservation']) delete record[key]
  Object.values(record).forEach(stripNewCursorFields)
}

function registerAction(session: GameSession, id: string, execute: ActionDefinition['execute']) {
  ;(session as unknown as { registry: { register: (definition: ActionDefinition) => void } }).registry.register({
    id, nameKey: 'actions.test.name', descriptionKey: 'actions.test.description', roundAvailable: 1, gainPerRound: {},
    canBeExecutedByPlayer: () => true, execute,
  })
}

const DECK = ['A119_FirewoodCollector', 'A131_CraftTeacher']
const CHAIN = '__TEST_lessons_chain__'
const payFood: ActionFlow = { type: 'leaf', actionId: 'pay', params: { food: 2 } }
const drawOccupation: ActionFlow = { type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: CHAIN, actionContext: { cardType: 'occupation', count: 1 } }
const offerWood = (playerId: string): ActionFlow => ({ type: 'leaf', actionId: 'gain', optional: true, targetPlayerId: playerId, params: { wood: 1 } })
const REVEAL = '__TEST_reveal__'
const reveal = (knownToPlayerIds: string[]): ActionFlow => ({ type: 'leaf', actionId: REVEAL, params: { knownToPlayerIds } })
const SHEEP = '__TEST_sheep__'
const giveSheep = (playerId: string): ActionFlow => ({ type: 'leaf', actionId: SHEEP, targetPlayerId: playerId, sourceCard: CHAIN })

function lessonsAfter(children: ActionFlow[]) {
  const session = game('D028_WritingDesk', 3, (state, actor) => {
    actor.minorPlayed = [CHAIN]
    state.ordinaryCardDecks.occupation = [...DECK]
  })
  registerAction(session, REVEAL, ({ state, params, reportProtectedObservation }) => {
    reportProtectedObservation?.({
      kind: 'hidden-information', recipientPlayerIds: state.players.map(player => player.id),
      knownToPlayerIds: params!.knownToPlayerIds as string[],
    })
    return { type: 'ok' }
  })
  registerAction(session, SHEEP, ({ player }) => {
    player.resources.sheep += 1
    return { type: 'ok' }
  })
  session.withCtx(() => requireActiveCardRegistry('space-use scope chain test').registerListener({
    id: CHAIN, cardIds: [CHAIN], mandatory: true, actionSpaces: ['lessons-4'], phases: ['before'],
    handler: () => ({ sourceCard: CHAIN, flow: { type: 'seq', children } }),
  }))
  return session
}

describe('extra occupation before a space that ends up unpayable (#2227)', () => {
  it.each([
    ['C028_TeachersDesk', 'house-redevelopment', 'skip'],
    ['C028_TeachersDesk', 'house-redevelopment', 'sheep'],
    ['D028_WritingDesk', 'lessons-4', 'skip'],
    ['D028_WritingDesk', 'lessons-4', 'sheep'],
    ['C028_TeachersDesk', 'major-improvement', 'skip'],
  ] as const)('%s on %s: returns every seat to the reward choice after P1 picks %s', (desk, space, choice) => {
    const session = game(desk)
    const start = table(session.getState())
    const played = playCrier(session, offerOccupation(session, 0, space, desk))
    expect(played.state.players[0]).toMatchObject({ occupationHand: [ARTIST], occupationPlayed: [...PLAYED, CRIER], resources: { food: 0 } })
    expect(scopes(session)).toEqual([])
    const atChoice = table(played)

    const handoff = reward(session, played, choice)
    expect(handoff.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 0, promptKey: 'ui.confirmPlayerSwitchUnpayable',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 0, toPlayerIndex: 1 },
      allowedCommands: ['resolveChoice', 'undoStep', 'undoAction'],
    })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: `action-${space}`, guarded: false }])

    const placement = answerAll(session, handoff, 0, choice)
    expect(food(placement)).toEqual([0, 2, 2, 2])
    expect(placement.state.players[0]!.resources).toMatchObject({ cattle: 1, sheep: choice === 'sheep' ? 2 : 0 })
    expect(session.undoStep()).toMatchObject({ ok: false })
    expect(session.undoAction()).toMatchObject({ ok: false })

    const restored = place(session, placement)
    expect(restored.ok, restored.error).toBe(true)
    expect(restored.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 0, promptKey: 'ui.interactionDairyCrierChoice',
      allowedCommands: ['resolveChoice', 'undoStep', 'undoAction'],
    })
    expect(table(restored)).toEqual(atChoice)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
    assertRejectedUnchanged(session, () => reward(session, restored, choice))

    if (desk === 'D028_WritingDesk') {
      const done = finish(session, place(session, answerAll(session, reward(session, restored, 'food'), 0, 'food')))
      expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
      expect(food(done)).toEqual([0, 2, 2, 2])
      expect(done.state.players[0]).toMatchObject({ occupationHand: [], occupationPlayed: [...PLAYED, CRIER, ARTIST], resources: { cattle: 1, sheep: 0 } })
      expect(rollbacks(done)).toBe(1)
      return
    }
    const undone = session.undoAction()
    expect(undone).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(table(undone)).toEqual(start)
  })

  it('settles the extra occupation, every reward and the Lessons occupation once when the space stays payable', () => {
    const session = game('D028_WritingDesk')
    const handoff = reward(session, playCrier(session, offerOccupation(session, 0, 'lessons-4', 'D028_WritingDesk')), 'food')
    expect(handoff.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 0, promptKey: 'ui.confirmPlayerSwitch',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 0, toPlayerIndex: 1 },
    })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: true }])

    const placement = answerAll(session, handoff, 0, 'food')
    expect(placement.interaction).toMatchObject({ anytimeActions: [], allowedCommands: ['resolveChoice'] })
    const done = finish(session, place(session, placement))

    expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(food(done)).toEqual([0, 2, 2, 2])
    expect(done.state.players[0]).toMatchObject({ occupationHand: [], occupationPlayed: [...PLAYED, CRIER, ARTIST], resources: { cattle: 1, sheep: 0, clay: 1 } })
    expect(done.state.players.slice(1).every(player => player.resources.sheep === 0 && player.resources.cattle === 0)).toBe(true)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(done)).toBe(0)
  })

  it.each([1, 2, 3])('accepts the reveal of seat %s together with its hand-off and restores the occupation choice', actor => {
    const session = game('D028_WritingDesk', actor)
    const start = table(session.getState())
    const offered = offerOccupation(session, actor, 'lessons-4', 'D028_WritingDesk')
    const atOccupation = table(offered)

    const handoff = playCrier(session, offered)
    expect(handoff.interaction).toMatchObject({
      stateId: 'wait', playerIndex: actor, promptKey: 'ui.confirmPlayerSwitchUnpayable',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: actor, toPlayerIndex: 0 },
      allowedCommands: ['resolveChoice', 'undoStep', 'undoAction'],
    })
    expect(handoff.state.players[actor]).toMatchObject({ occupationHand: [ARTIST], resources: { food: 0 } })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: false }])

    const restored = place(session, answerAll(session, handoff, actor, 'skip'))
    expect(restored.ok, restored.error).toBe(true)
    expect(restored.interaction).toMatchObject({ stateId: 'wait', playerIndex: actor, promptKey: 'ui.interactionChooseOccupation' })
    expect(table(restored)).toEqual(atOccupation)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
    assertRejectedUnchanged(session, () => playCrier(session, restored))

    const undone = session.undoAction()
    expect(undone).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(table(undone)).toEqual(start)
  })

  it('guards the space once the reward of a later seat makes it payable', () => {
    const session = game('D028_WritingDesk', 2)
    const handoff = playCrier(session, offerOccupation(session, 2, 'lessons-4', 'D028_WritingDesk'))
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: false }])

    const placement = answerAll(session, handoff, 2, 'food')
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: true }])
    const done = finish(session, place(session, placement))

    expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(food(done)).toEqual([2, 2, 0, 2])
    expect(done.state.players[2]!.occupationPlayed).toEqual([...PLAYED, CRIER, ARTIST])
    expect(rollbacks(done)).toBe(0)
  })

  it.each([
    ['an unknown draw', drawOccupation, false],
    ['a reveal another player also knew', reveal(['p4', 'p1']), false],
    ['a reveal only its owner knew', reveal(['p4']), true],
    ['nothing new', undefined, true],
  ] as const)('hands off before an unpayable space after %s only when the owner alone knew it', (_label, step, accepted) => {
    const session = lessonsAfter([payFood, ...(step ? [step] : []), offerWood('p1')])
    const before = table(session.getState())

    const response = session.takeAction(3, 'lessons-4')

    if (accepted) {
      expect(response.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, promptKey: 'ui.confirmPlayerSwitchUnpayable' })
      expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: false }])
      return
    }
    expect(response).toMatchObject({ ok: false, error: 'protectedObservationRejected', interaction: { stateId: 'idle' } })
    expect(table(response)).toEqual(before)
    expect(response.state.ordinaryCardDecks.occupation).toEqual(DECK)
    expect(scopes(session)).toEqual([])
    expect(session.takeAction(3, 'lessons-4')).toMatchObject({ ok: false, error: 'command unavailable until game state changes' })
  })
})

describe('another seat under a space-use scope', () => {
  const guarded = [{ hostNodeId: 'action-lessons-4', guarded: true }]
  const unguarded = [{ hostNodeId: 'action-lessons-4', guarded: false }]
  const goods = (response: SessionResponse) => response.state.players.map(player => [player.resources.food, player.resources.wood])

  it.each([
    ['nothing was revealed', []],
    ['its owner revealed what it alone knew', [reveal(['p4'])]],
  ] as const)('returns the scope to unguarded when a payment inside the command of another seat leaves the space unpayable and %s', (_label, revealed) => {
    const session = lessonsAfter([...revealed, offerWood('p1'), offerWood('p2'), payFood, offerWood('p3')])
    const start = table(session.getState())
    const handoff = session.takeAction(3, 'lessons-4')
    expect(handoff.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, promptKey: 'ui.confirmPlayerSwitch' })
    expect(scopeFacts(session)).toEqual(guarded)

    const first = accept(session, finish(session, handoff))
    expect(goods(first)).toEqual([[0, 1], [0, 0], [0, 0], [2, 0]])
    expect(scopeFacts(session)).toEqual(guarded)

    const paid = accept(session, finish(session, first))
    expect(paid.ok, paid.error).toBe(true)
    expect(goods(paid)).toEqual([[0, 1], [0, 1], [0, 0], [0, 0]])
    expect(scopeFacts(session)).toEqual(unguarded)

    const restored = accept(session, finish(session, paid))
    expect(restored).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(table(restored)).toEqual(start)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
    expect(session.takeAction(3, 'lessons-4')).toMatchObject({ ok: false, error: 'command unavailable until game state changes' })
  })

  it('still rejects that command once a draw was published under the guard', () => {
    const session = lessonsAfter([offerWood('p1'), drawOccupation, offerWood('p2'), payFood, offerWood('p3')])
    const published = accept(session, finish(session, session.takeAction(3, 'lessons-4')))
    expect(published.state.ordinaryCardDecks.occupation).toEqual(DECK.slice(1))
    expect(published.state.players[3]!.occupationHand).toEqual([CRIER, ARTIST, DECK[0]])
    const offered = finish(session, published)
    expect(scopeFacts(session)).toContainEqual(guarded[0])

    const rejected = accept(session, offered)

    expect(rejected).toMatchObject({ ok: false, error: 'commandRejected', interaction: { stateId: 'wait', playerIndex: 1 } })
    expect(goods(rejected)).toEqual([[0, 1], [0, 0], [0, 0], [2, 0]])
    expect(rejected.state.ordinaryCardDecks.occupation).toEqual(DECK.slice(1))
    expect(rejected.state.players[3]!.occupationHand).toEqual([CRIER, ARTIST, DECK[0]])
    expect(scopeFacts(session)).toContainEqual(guarded[0])
    expect(rollbacks(rejected)).toBe(0)
  })

  it('still rejects that command when it draws a card itself', () => {
    const session = lessonsAfter([offerWood('p1'), drawOccupation, payFood])
    const offered = finish(session, session.takeAction(3, 'lessons-4'))
    expect(scopeFacts(session)).toEqual(guarded)
    const before = table(offered)

    const rejected = accept(session, offered)

    expect(rejected).toMatchObject({ ok: false, error: 'protectedObservationRejected', interaction: { stateId: 'wait', playerIndex: 0 } })
    expect(table(rejected)).toEqual(before)
    expect(rejected.state.ordinaryCardDecks.occupation).toEqual(DECK)
    expect(scopeFacts(session)).toEqual(guarded)
    expect(rollbacks(rejected)).toBe(0)
  })

  it('restores an unguarded scope when the command of another seat draws a card and reaches the unpayable space', () => {
    const session = lessonsAfter([payFood, offerWood('p1'), drawOccupation])
    const start = table(session.getState())
    const offered = finish(session, session.takeAction(3, 'lessons-4'))
    expect(scopeFacts(session)).toEqual(unguarded)

    const restored = accept(session, offered)

    expect(restored).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(table(restored)).toEqual(start)
    expect(restored.state.ordinaryCardDecks.occupation).toEqual(DECK)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
    expect(session.takeAction(3, 'lessons-4')).toMatchObject({ ok: false, error: 'command unavailable until game state changes' })
  })
})

describe('space-use scope across expansion, undo and recovery', () => {
  it('keeps the scope when the actor undoes a step after the space expanded', () => {
    let session = game('C028_TeachersDesk', 3, hammer(1))
    const offered = offerOccupation(session, 3, 'house-redevelopment', 'C028_TeachersDesk')
    const atOccupation = table(offered)
    expect(playCrier(session, offered).interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.confirmPlayerSwitchUnpayable' })
    const scope = scopeFacts(session)
    expect(scope).toEqual([{ hostNodeId: 'action-house-redevelopment', guarded: false }])
    session = reload(session)

    const build = place(session, answerAll(session, session.getState(), 3, 'skip'))
    expect(build.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, promptKey: 'ui.interactionHammerCrusherBuild', sourceCard: HAMMER })
    expect(build.state.players[3]!.resources).toMatchObject({ clay: 5, reed: 3, stone: 1, cattle: 1 })
    expect(scopeFacts(session)).toEqual(scope)

    const undone = session.undoStep()
    expect(undone).toMatchObject({ ok: true, interaction: { stateId: 'wait', playerIndex: 3, request: { kind: 'animal-reorg' } } })
    expect(undone.state.players[3]!.resources).toMatchObject({ clay: 3, reed: 2, stone: 1, cattle: 1 })
    expect(scopeFacts(session)).toEqual(scope)

    const rebuilt = place(session, undone, 'house')
    expect(rebuilt.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, promptKey: 'ui.interactionHammerCrusherBuild' })
    expect(rebuilt.state.players[3]!.houseAnimals).toEqual({ '2-0': 'cattle' })
    session = reload(session)

    const restored = session.resolveChoice(3, '__skip__')
    expect(restored.ok, restored.error).toBe(true)
    expect(restored.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, promptKey: 'ui.interactionChooseOccupation' })
    expect(table(restored)).toEqual(atOccupation)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
  })

  it('rolls back from the same prompt when another seat confirmed after the placement', () => {
    const session = game('C028_TeachersDesk', 0, hammer(1))
    const played = playCrier(session, offerOccupation(session, 0, 'house-redevelopment', 'C028_TeachersDesk'))
    const atChoice = table(played)

    const build = finish(session, place(session, answerAll(session, reward(session, played, 'skip'), 0, 'skip')))
    expect(build.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey: 'ui.interactionHammerCrusherBuild' })
    expect(waiting(build).allowedCommands).not.toContain('undoStep')
    expect(session.undoStep()).toMatchObject({ ok: false, error: 'no history to undo' })

    const restored = session.resolveChoice(0, '__skip__')
    expect(restored.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey: 'ui.interactionDairyCrierChoice' })
    expect(table(restored)).toEqual(atChoice)
    expect(scopes(session)).toEqual([])
  })

  it('drops the scope when the actor undoes the hand-off before confirming it', () => {
    const session = game('D028_WritingDesk')
    const start = table(session.getState())
    const played = playCrier(session, offerOccupation(session, 0, 'lessons-4', 'D028_WritingDesk'))
    reward(session, played, 'skip')
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: false }])

    const undone = session.undoStep()
    expect(undone.interaction).toEqual(played.interaction)
    expect(scopes(session)).toEqual([])

    const handoff = reward(session, undone, 'food')
    expect(handoff.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.confirmPlayerSwitch' })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: true }])

    const idle = session.undoAction()
    expect(idle).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(table(idle)).toEqual(start)
    expect(scopes(session)).toEqual([])
  })

  it.each(['an extra placement', 'a linked space', 'a moved person'] as const)('opens the scope on a space reached through %s', path => {
    const helper = '__TEST_second_space__'
    const session = game('D028_WritingDesk', 0, (state, actor) => {
      if (path === 'an extra placement') {
        actor.minorPlayed.push('B024_Lasso')
        state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
        return
      }
      actor.minorPlayed.push(helper)
      actor.resources.food = 1
    })
    session.withCtx(() => requireActiveCardRegistry('space-use scope second space test').registerListener({
      id: helper, cardIds: [helper], mandatory: true, actionSpaces: ['day-laborer'], phases: ['immediatelyAfter'],
      handler: ({ actionSpaceUse }) => ({ sourceCard: helper, flow: path === 'a linked space'
        ? { type: 'leaf', actionId: 'use-linked-space', sourceCard: helper, params: { targetSpaceId: 'lessons-4', ...actionSpaceUse!.personUse! } }
        : { type: 'leaf', actionId: 'move-farmer-to-space', sourceCard: helper } }),
    }))
    let offered = session.takeAction(0, path === 'an extra placement' ? 'sheep-market' : 'day-laborer')
    if (path === 'an extra placement') {
      const lasso = pick(session, place(session, offered), option => option.value === 'B024_Lasso')
      offered = pick(session, accept(session, lasso), option => option.value === 'lessons-4')
    }
    if (path === 'a moved person') offered = pick(session, offered, option => option.value === 'lessons-4')
    expect(waiting(offered)).toMatchObject({ playerIndex: 0, sourceCard: 'D028_WritingDesk' })
    const played = playCrier(session, accept(session, offered))
    const atChoice = table(played)

    const handoff = reward(session, played, 'skip')
    expect(handoff.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey: 'ui.confirmPlayerSwitchUnpayable' })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: expect.any(String), guarded: false }])

    const restored = place(session, answerAll(session, handoff, 0, 'skip'))
    expect(restored.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey: 'ui.interactionDairyCrierChoice' })
    expect(table(restored)).toEqual(atChoice)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
  })

  it('opens the scope when its owner hands an animal placement straight to another seat', () => {
    const session = lessonsAfter([payFood, giveSheep('p1')])
    const start = table(session.getState())

    const placement = session.takeAction(3, 'lessons-4')
    expect(placement.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'animal-reorg' } })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-lessons-4', guarded: false }])

    const restored = place(session, placement)
    expect(restored).toMatchObject({ ok: true, interaction: { stateId: 'idle' } })
    expect(table(restored)).toEqual(start)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
  })

  it('opens no scope for a space first reached inside the command of another seat', () => {
    const helper = '__TEST_late_space__'
    const gain = '__TEST_late_space_sheep__'
    const session = game('D028_WritingDesk', 3, (_state, actor) => {
      actor.minorPlayed = [helper]
      actor.resources.food = 0
    })
    registerAction(session, gain, ({ player }) => {
      player.resources.sheep += 1
      return { type: 'ok' }
    })
    session.withCtx(() => {
      const registry = requireActiveCardRegistry('space-use scope late space test')
      registry.registerListener({
        id: helper, cardIds: [helper], mandatory: true, actionSpaces: ['day-laborer'], phases: ['immediatelyAfter'],
        handler: ({ actionSpaceUse }) => ({ sourceCard: helper, flow: { type: 'seq', children: [
          { type: 'leaf', actionId: gain, targetPlayerId: 'p1', sourceCard: helper },
          { type: 'leaf', actionId: 'use-linked-space', sourceCard: helper, params: { targetSpaceId: 'lessons-4', ...actionSpaceUse!.personUse! } },
        ] } }),
      })
      registry.registerListener({
        id: `${helper}-before`, cardIds: [helper], mandatory: true, actionSpaces: ['lessons-4'], phases: ['before'],
        handler: () => ({ sourceCard: helper, flow: { type: 'seq', children: [payFood, offerWood('p2')] } }),
      })
    })

    const handoff = place(session, session.takeAction(3, 'day-laborer'))
    expect(handoff.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 3, promptKey: 'ui.confirmPlayerSwitch',
      request: { kind: 'confirm-player-switch', fromPlayerIndex: 3, toPlayerIndex: 1 },
    })
    expect(scopes(session)).toEqual([])

    const blocked = accept(session, finish(session, handoff))
    expect(blocked.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, request: { kind: 'engine-blocked', actionId: 'occupation' } })
    expect(rollbacks(blocked)).toBe(0)
  })

  it('keeps an in-flight game saved before the scope existed operable', () => {
    let session = game('C028_TeachersDesk', 3, hammer(1))
    const handoff = playCrier(session, offerOccupation(session, 3, 'house-redevelopment', 'C028_TeachersDesk'))
    const build = place(session, answerAll(session, handoff, 3, 'skip'))
    expect(build.interaction).toMatchObject({ promptKey: 'ui.interactionHammerCrusherBuild' })
    session = reload(session, snapshot => {
      stripNewCursorFields(snapshot)
      snapshot.sessionCursor.provisionalContinuationScopes = []
    })

    const blocked = session.resolveChoice(3, '__skip__')
    expect(blocked).toMatchObject({
      ok: true,
      interaction: { stateId: 'wait', playerIndex: 3, request: { kind: 'engine-blocked', actionId: 'renovate-house' } },
    })
    expect(session.undoStep()).toMatchObject({ ok: true, interaction: { stateId: 'wait', promptKey: 'ui.interactionHammerCrusherBuild' } })
  })

  it('still restores a scope that an older cursor keyed on the expanded step', () => {
    let session = game('C028_TeachersDesk', 3, (state, actor) => {
      hammer(2)(state, actor)
      state.players[0]!.occupationPlayed.push('D128_BuildingTycoon')
      state.players[0]!.resources.food = 1
    })
    const build = pick(session, session.takeAction(3, 'house-redevelopment'), option => option.value === '__skip__')
    const plan = accept(session, build)
    const selection = waiting(plan)
    if (selection.request.kind !== 'farm-select' || selection.request.farm.farmType !== 'room') throw new Error('expected the room plan')
    const atPlan = table(plan)
    const room = selection.request.farm.selectableTiles[0]!
    const handoff = session.commitSelectionChoice(3, { rooms: [room] })
    expect(handoff.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, promptKey: 'ui.confirmPlayerSwitchUnpayable' })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: 'action-house-redevelopment', guarded: false }])
    expect(finish(session, handoff).interaction).toMatchObject({ playerIndex: 0, sourceCard: 'D128_BuildingTycoon' })

    session = reload(session, snapshot => {
      const expanded = snapshot.sessionCursor.engineStackCursor.frames
        .flatMap(frame => frame.engineSnapshot.treeCursor)
        .find(node => node.data.continuationHostId === 'action-house-redevelopment' && node.state !== 'resolved')!
      stripNewCursorFields(snapshot)
      for (const scope of snapshot.sessionCursor.provisionalContinuationScopes) scope.hostNodeId = expanded.id
    })
    expect(scopeFacts(session)).toEqual([{ hostNodeId: expect.stringContaining('renovate-house'), guarded: false }])

    const restored = finish(session, session.resolveChoice(0, '__skip__'))
    expect(restored.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, request: { kind: 'farm-select' } })
    expect(table(restored)).toEqual(atPlan)
    expect(scopes(session)).toEqual([])
    expect(rollbacks(restored)).toBe(1)
    expect(session.commitSelectionChoice(3, { rooms: [room] })).toMatchObject({ ok: false, error: 'command unavailable until game state changes' })
  })
})

describe('reserve cooking under a guarded space-use scope', () => {
  it('lets the scope owner cook an animal it is placing and keeps every other anytime action closed', () => {
    const session = game('D028_WritingDesk', 0, (_state, actor) => { actor.improvements = [FIREPLACE] })
    const handoff = reward(session, playCrier(session, offerOccupation(session, 0, 'lessons-4', 'D028_WritingDesk')), 'food')
    const placement = answerAll(session, handoff, 0, 'food')
    const guarded = [{ hostNodeId: 'action-lessons-4', guarded: true }]
    expect(scopeFacts(session)).toEqual(guarded)
    expect(placement.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 0, anytimeActions: [], allowedCommands: ['resolveChoice'],
      request: { kind: 'animal-reorg', reserveCooking: {
        available: { cattle: 1 },
        catalog: [expect.objectContaining({ sourceId: FIREPLACE, from: { cattle: 1 }, to: { food: 3 } })],
      } },
    })
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, 'exchange'))
    for (const other of [1, 2, 3]) assertRejectedUnchanged(session, () => cook(session, placement, other))

    const cooked = cook(session, placement, 0)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources).toMatchObject({ food: 5, cattle: 0 })
    expect(scopeFacts(session)).toEqual(guarded)

    const done = finish(session, place(session, cooked))
    expect(done.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(food(done)).toEqual([3, 2, 2, 2])
    expect(done.state.players[0]!.occupationPlayed).toEqual([...PLAYED, CRIER, ARTIST])
  })

  it('lets another seat cook the animal it is placing and nobody answer for it', () => {
    const helper = '__TEST_direct_reorg_helper__'
    const gain = '__TEST_direct_reorg_gain__'
    const session = game('C028_TeachersDesk', 3, (state, actor) => {
      hammer(3)(state, actor)
      state.players[1]!.improvements = [FIREPLACE]
      state.players[1]!.occupationPlayed.push(helper)
    })
    registerAction(session, gain, ({ player }) => {
      player.resources.sheep += 1
      return { type: 'ok' }
    })
    session.withCtx(() => requireActiveCardRegistry('space-use scope reorg test').registerListener({
      id: helper, cardIds: [helper], actions: ['construct'], phases: ['before'], scope: 'opponent',
      handler: () => ({ sourceCard: helper, flow: { type: 'leaf', actionId: gain, sourceCard: helper } }),
    }))
    const build = pick(session, session.takeAction(3, 'house-redevelopment'), option => option.value === '__skip__')
    expect(waiting(build)).toMatchObject({ playerIndex: 3, sourceCard: HAMMER })

    const placement = accept(session, build)
    const [renovation, construction] = scopes(session)
    expect(renovation).toMatchObject({ hostNodeId: 'action-house-redevelopment', guarded: true })
    expect(construction).toMatchObject({ guarded: true, parentScopeId: renovation!.id })
    expect(placement.interaction).toMatchObject({
      stateId: 'wait', playerIndex: 1, anytimeActions: [], allowedCommands: ['resolveChoice'],
      request: { kind: 'animal-reorg', reserveCooking: {
        available: { sheep: 1 },
        catalog: [expect.objectContaining({ sourceId: FIREPLACE, from: { sheep: 1 }, to: { food: 2 } })],
      } },
    })
    assertRejectedUnchanged(session, () => session.takeAnytimeAction(1, 'exchange'))
    for (const other of [0, 2, 3]) assertRejectedUnchanged(session, () => cook(session, placement, other))

    const cooked = cook(session, placement, 1)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[1]!.resources).toMatchObject({ food: 2, sheep: 0 })
    expect(scopes(session).map(scope => scope.guarded)).toEqual([true, true])

    const plan = place(session, cooked)
    expect(plan.interaction).toMatchObject({ stateId: 'wait', playerIndex: 3, request: { kind: 'farm-select' } })
    expect(session.undoStep()).toMatchObject({ ok: false, error: 'no history to undo' })
  })
})
