import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { LocalSandboxCore } from '../../client/local-sandbox/worker-core.ts'
import { createWorkSession } from '../../server/__tests__/_helpers/session-fixtures.ts'
import { GameSession, type SessionResponse } from '../../server/game/authoritative-session.ts'
import { RoomHistoryStore } from '../../server/game/persistence/room-history-store.ts'
import { markAllWorkersUsed, setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player.ts'
import { rehydrateState, serializeSessionSnapshot } from '../../shared/session/serialization.ts'

const producer = 'de7050a99f65ae3623b0abf6b275b4e8ba6401e7'
const sources = ['shared/session/session-core.ts', 'shared/session/phases/round.ts', 'shared/session/stage-dispatch.ts', 'shared/engine/engine-stack.ts']
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const blobs = Object.fromEntries(sources.map(path => [path, git('rev-parse', `${producer}:${path}`)]))
assert.deepEqual(blobs, {
  'shared/session/session-core.ts': '998b598e3c89c4115572336dfa2961674c205618',
  'shared/session/phases/round.ts': '5696de1e61cd442b1b2169fcb2a95d8cf965a254',
  'shared/session/stage-dispatch.ts': '1823cb017b78b9223738c5ae3764ed7a6f8b2538',
  'shared/engine/engine-stack.ts': '501551f69eb69567375c2a5c8927f85593976db5',
}, 'Pinned predecessor session sources')

type Wait = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
type StoredRow = Record<string, unknown>
type HistoryEntryFields = { actionStart: boolean; undoBoundary?: boolean; postObservation?: true; turnOffer?: true; seat?: number }

const wait = (response: SessionResponse, playerIndex: number, kind: Wait['request']['kind']): Wait => {
  assert.ok(response.ok, response.error)
  const interaction = response.interaction
  assert.ok(interaction.stateId === 'wait', `expected ${kind}, got ${interaction.stateId}`)
  assert.deepEqual({ playerIndex: interaction.playerIndex, kind: interaction.request.kind }, { playerIndex, kind })
  return interaction
}
const optionValues = (interaction: Wait): string[] => interaction.request.kind === 'choice' ? interaction.request.options.map(option => option.value) : []
const history = (session: GameSession): HistoryEntryFields[] => session.createSessionPrivateCursor().history as unknown as HistoryEntryFields[]

const store = async (session: GameSession, roomId: string) => {
  const rows = { history: [] as StoredRow[], recovery: [] as StoredRow[] }
  const statement = (sql: string) => ({
    run: async ({ roomId: _roomId, ...row }: StoredRow) => {
      ;(sql.includes('room_history_nodes') ? rows.history : rows.recovery).push(row)
      return { changes: 1 }
    },
    all: async () => [],
    get: async () => undefined,
  })
  const historyStore = new RoomHistoryStore({ prepare: statement } as never)
  const packed = historyStore.prepare(roomId, session.withCtx(() => serializeSessionSnapshot(session.state, session)))
  await historyStore.write(roomId, packed.nodes, packed.recoveryNodes)
  return { stateJson: packed.json, historyNodes: rows.history, recoveryNodes: rows.recovery }
}

const record = async (name: string, session: GameSession, response: SessionResponse) => {
  const entries = history(session)
  assert.ok(entries.length > 0, `${name} keeps undo history`)
  assert.ok(entries.every(entry => typeof entry.undoBoundary === 'boolean' && entry.seat === undefined), `${name} writes the predecessor entry format`)
  const interaction = response.interaction
  assert.ok(interaction.stateId === 'wait')
  return {
    playerCount: session.state.players.length,
    interaction: { playerIndex: interaction.playerIndex, kind: interaction.request.kind, sourceCard: interaction.sourceCard ?? null, options: optionValues(interaction) },
    allowedCommands: interaction.allowedCommands,
    ...(await store(session, name)),
  }
}

const midAction = () => {
  const session = new GameSession(42, undefined, { playerCount: 2 })
  const state = session.getState().state
  state.round = 6
  state.currentPlayerIndex = 1
  const space = state.actionSpaces.find(entry => entry.id === 'house-redevelopment')!
  space.roundAvailable = 1
  space.takenBy = []
  const [owner, actor] = state.players
  owner!.occupationPlayed.push('C146_WorkshopAssistant')
  owner!.playedCards = ['occupation:C146_WorkshopAssistant']
  owner!.cardStates = { C146_WorkshopAssistant: { extraData: { pairs: ['WC'] } } }
  for (const player of [owner!, actor!]) {
    Object.assign(player.resources, { clay: 10, reed: 10, stone: 10, wood: 10, food: 10 })
    player.houseType = 'wood'
    player.rooms = 2
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
  }
  session.loadState(state)
  wait(session.takeAction(1, 'house-redevelopment'), 1, 'confirm-player-switch')
  const offer = wait(session.resolveChoice(1, 'confirm'), 0, 'choice')
  assert.equal(offer.sourceCard, 'C146_WorkshopAssistant')
  wait(session.resolveChoice(0, optionValues(offer).find(value => value !== '__skip__')!), 0, 'confirm-player-switch')
  const response = session.resolveChoice(0, 'confirm')
  assert.deepEqual(optionValues(wait(response, 1, 'choice')), ['action-improvement-2', '__skip__'])
  assert.ok(history(session).some(entry => entry.undoBoundary))
  return { session, response }
}

const feedingQueue = () => {
  const session = createWorkSession({ seed: 5401, options: { playerCount: 3 }, configure: state => {
    state.round = 4
    for (const space of state.actionSpaces) space.takenBy = []
    for (const player of state.players) {
      Object.assign(player.resources, { food: 2, grain: 2, vegetable: 0, wood: 0 })
      player.fields = []
      player.improvements = []
      player.minorPlayed = []
      player.occupationPlayed = []
      player.cardStates = {}
      markAllWorkersUsed(state, player)
    }
  } })
  wait(session.performRoundEnd(), 0, 'feed')
  const response = session.resolveChoice(0, 'confirm', { selections: [] })
  wait(response, 1, 'feed')
  assert.ok(history(session).at(-1)!.undoBoundary)
  return { session, response }
}

const postDisclosure = () => {
  const session = createWorkSession({ seed: 42, configure: state => {
    state.currentPlayerIndex = 0
    state.round = 1
    const owner = state.players[0]!
    setActiveWorkerCount(owner, 2)
    setWorkersAtHome(state, owner, 2)
    owner.minorHand = ['B003_Moonshine']
    owner.occupationHand = ['A116_WoodCutter', 'A117_WoodCarrier']
    Object.assign(owner.resources, { food: 3, vegetable: 2 })
    owner.improvements = ['Major_Fireplace1']
    state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
    for (const player of state.players.slice(1)) {
      setActiveWorkerCount(player, 2)
      setWorkersAtHome(state, player, 2)
      player.resources.food = 5
    }
  } })
  let response = session.takeAction(0, 'meeting-place')
  const improvement = optionValues(wait(response, 0, 'choice')).find(value => value.startsWith('action-improvement-'))
  if (improvement) response = session.resolveChoice(0, improvement)
  if (response.interaction.stateId === 'wait' && response.interaction.sourceCard !== 'B003_Moonshine') response = session.resolveChoice(0, 'B003_Moonshine')
  assert.equal(wait(response, 0, 'choice').sourceCard, 'B003_Moonshine')
  assert.equal(session.state.pendingUndoBoundary, true)
  response = session.takeAnytimeAction(0, 'exchange')
  assert.deepEqual(optionValues(wait(response, 0, 'choice')), ['trade:3:2', 'cancel'])
  assert.deepEqual(history(session).at(-1), { ...history(session).at(-1), undoBoundary: true, postObservation: true })
  assert.ok(response.interaction.allowedCommands.includes('undoStep'))
  return { session, response }
}

const engineBlocked = () => {
  const session = createWorkSession({ seed: 2201, options: { playerCount: 3 }, configure: state => {
    state.round = 5
    state.currentPlayerIndex = 1
    for (const player of state.players) {
      player.occupationPlayed = []
      player.minorPlayed = []
      Object.assign(player.resources, { wood: 0, food: 0, vegetable: 0, grain: 0 })
    }
    state.players[0]!.occupationPlayed = ['B138_ForestGuardian']
    const payer = state.players[1]!
    payer.improvements = ['Major_Fireplace1']
    state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_Fireplace1')
    payer.resources.vegetable = 1
    state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 5
  } })
  wait(session.takeAction(1, 'forest'), 1, 'choice')
  const response = session.resolveChoice(1, 'continue')
  wait(response, 1, 'engine-blocked')
  assert.deepEqual(response.interaction.allowedCommands, ['undoStep', 'undoAction'])
  return { session, response }
}

const beforeActionWindow = () => {
  const session = createWorkSession({ seed: 2201, options: { playerCount: 3 }, configure: state => {
    state.round = 5
    state.currentPlayerIndex = 1
    for (const player of state.players) {
      player.occupationPlayed = []
      player.minorPlayed = []
      Object.assign(player.resources, { wood: 0, food: 0, vegetable: 0, grain: 0 })
    }
    state.players[0]!.occupationPlayed = ['B138_ForestGuardian']
    const payer = state.players[1]!
    payer.occupationPlayed = ['CFL034_FranciscanMonk']
    payer.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
    state.ordinaryCardDecks.occupation = ['A119_FirewoodCollector', 'A131_CraftTeacher']
    state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 5
  } })
  const response = session.takeAction(1, 'forest')
  const window = wait(response, 1, 'choice')
  assert.equal(window.promptKey, 'ui.interactionBeforeAnytime')
  assert.deepEqual(optionValues(window), ['continue'])
  assert.deepEqual(window.allowedCommands.filter(command => command.startsWith('undo')), ['undoStep', 'undoAction'])
  const fork = new GameSession(rehydrateState(JSON.parse(JSON.stringify(session.withCtx(() => serializeSessionSnapshot(session.state, session))))))
  try {
    wait(fork.resolveChoice(1, 'continue'), 1, 'engine-blocked')
  } finally {
    fork.dispose()
  }
  return { session, response }
}

const turnOffer = () => {
  const session = createWorkSession({ seed: 9201, configure: state => {
    state.currentPlayerIndex = 1
    state.round = 1
    const owner = state.players[0]!
    setActiveWorkerCount(owner, 1)
    setWorkersAtHome(state, owner, 0)
    const worker = owner.workers.find(candidate => candidate.isActive)!
    worker.isNewborn = true
    const fishing = state.actionSpaces.find(space => space.id === 'fishing')!
    fishing.takenBy = [{ playerId: owner.id, workerId: worker.id }] as typeof fishing.takenBy
    owner.occupationPlayed = ['A092_AdoptiveParents']
    owner.resources.food = 3
    const other = state.players[1]!
    setActiveWorkerCount(other, 1)
    setWorkersAtHome(state, other, 1)
  } })
  wait(session.takeAction(1, 'forest'), 1, 'confirm-next-player')
  const response = session.resolveChoice(1, 'confirm')
  assert.equal(wait(response, 0, 'choice').sourceCard, 'A092_AdoptiveParents')
  assert.equal(history(session).at(-1)!.turnOffer, true)
  return { session, response }
}

const provisionalScope = () => {
  const session = new GameSession(563, undefined, { playerCount: 2 })
  for (const player of session.state.players) {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    Object.assign(player.resources, { wood: 10, reed: 10 })
  }
  session.loadState(session.state)
  session.state.round = 6
  const builder = session.state.players[0]!
  builder.houseType = 'clay'
  builder.minorPlayed = ['D014_HammerCrusher']
  Object.assign(builder.resources, { clay: 5, reed: 2, stone: 2 })
  session.state.players[1]!.occupationPlayed = ['D128_BuildingTycoon']
  session.loadState(session.state)
  const construct = wait(session.takeAction(0, 'house-redevelopment'), 0, 'choice')
  const rooms = session.resolveChoice(0, optionValues(construct).find(value => value !== '__skip__')!)
  const farm = wait(rooms, 0, 'farm-select')
  assert.ok(farm.request.kind === 'farm-select')
  let response = session.commitSelectionChoice(0, { rooms: [farm.request.farm.selectableTiles[0]!] })
  while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
    response = session.resolveChoice(response.interaction.playerIndex, 'confirm')
  }
  assert.equal(wait(response, 1, 'choice').sourceCard, 'D128_BuildingTycoon')
  const scopes = session.createSessionPrivateCursor().provisionalContinuationScopes
  assert.equal(scopes.length, 1)
  assert.ok(scopes[0]!.checkpoint.history.length > 0)
  return { session, response }
}

const reorganize = () => {
  const session = createWorkSession({ seed: 77, configure: state => {
    state.currentPlayerIndex = 0
    state.round = 3
    const space = state.actionSpaces.find(entry => entry.id === 'sheep-market')!
    space.roundAvailable = 1
    space.takenBy = []
    space.resources = { ...space.resources, sheep: 3 }
  } })
  const response = session.takeAction(0, 'sheep-market')
  wait(response, 0, 'animal-reorg')
  const frames = session.createSessionPrivateCursor().engineStackCursor.frames as unknown as Array<{ reason: string; undoBoundaryOnResolve?: boolean }>
  assert.deepEqual(frames.map(frame => [frame.reason, frame.undoBoundaryOnResolve]), [['top-level', undefined], ['reorganize', false]])
  return { session, response }
}

const sandbox = () => {
  const viewer = { visiblePlayerIds: [], mode: 'debug' } as const
  const core = new LocalSandboxCore()
  const started = core.init({ cards: [], playerCount: 2, seed: 42 }, viewer)
  const seat = started.payload.state.currentPlayerIndex
  const { payload, persist } = core.call('takeAction', [seat, 'lessons'], viewer)
  assert.ok(payload.interaction.stateId === 'wait' && payload.interaction.request.kind === 'choice' && payload.interaction.playerIndex === seat)
  const entries = persist.serializedState.sessionCursor.history as unknown as HistoryEntryFields[]
  assert.ok(entries.length > 0 && entries.every(entry => typeof entry.undoBoundary === 'boolean' && entry.seat === undefined))
  return {
    persisted: JSON.parse(JSON.stringify(persist)),
    interaction: { playerIndex: seat, kind: payload.interaction.request.kind, options: payload.interaction.request.options.map(option => option.value) },
    allowedCommands: payload.interaction.allowedCommands,
  }
}

const scenarios = { 'mid-action': midAction, 'feeding-queue': feedingQueue, 'post-disclosure': postDisclosure, 'engine-blocked': engineBlocked, 'before-action-window': beforeActionWindow, 'turn-offer': turnOffer, 'provisional-scope': provisionalScope, reorganize }
const rooms: Record<string, unknown> = {}
for (const [name, scenario] of Object.entries(scenarios)) {
  const { session, response } = scenario()
  try { rooms[name] = await record(name, session, response) } finally { session.dispose() }
}
const target = process.env.LEGACY_UNDO_HISTORY_FIXTURE ?? process.argv[2]
assert.ok(target, 'Pass the output .json.gz path')
mkdirSync(dirname(target), { recursive: true })
writeFileSync(target, gzipSync(`${JSON.stringify({ producer, blobs, rooms, sandbox: sandbox() })}\n`))
process.stdout.write(`${target}: ${Object.keys(rooms).join(', ')}, sandbox\n`)
