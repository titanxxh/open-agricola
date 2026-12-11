import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createWorkSession } from '../../server/__tests__/_helpers/session-fixtures.ts'
import type { GameSession, SessionResponse } from '../../server/game/authoritative-session.ts'
import { RoomHistoryStore } from '../../server/game/persistence/room-history-store.ts'
import type { GameState } from '../../shared/contract/types.ts'
import { setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player.ts'
import { serializeSessionSnapshot } from '../../shared/session/serialization.ts'

const producer = '5b918a20d9bb4f45f33521fce7f6da05f092fcb1'
const source = 'shared/session/session-core.ts'
const blob = execFileSync('git', ['rev-parse', `${producer}:${source}`], { encoding: 'utf8' }).trim()
assert.equal(blob, '1dc3194ffe076e581e8452b63fcb054cd949763a', 'Pinned producer session source')

type Wait = Extract<SessionResponse['interaction'], { stateId: 'wait' }>
type StoredRow = Record<string, unknown>

const wait = (response: SessionResponse, kind: Wait['request']['kind']): Wait => {
  assert.ok(response.ok, response.error)
  const interaction = response.interaction
  assert.ok(interaction.stateId === 'wait', `expected ${kind}, got ${interaction.stateId}`)
  assert.deepEqual({ playerIndex: interaction.playerIndex, kind: interaction.request.kind }, { playerIndex: 0, kind })
  return interaction
}
const optionValues = (interaction: Wait): string[] => interaction.request.kind === 'choice' ? interaction.request.options.map(option => option.value) : []
const admission = (interaction: Wait) => ({
  allowedCommands: interaction.allowedCommands,
  anytimeActions: interaction.anytimeActions.map(action => action.id),
})

const blockedPlayer = (cards: { minorHand: string[]; occupationHand: string[]; wood: number }) => (state: GameState) => {
  state.round = 1
  state.currentPlayerIndex = 0
  for (const space of state.actionSpaces) space.takenBy = []
  for (const player of state.players) {
    setActiveWorkerCount(player, 2)
    setWorkersAtHome(state, player, 2)
  }
  const player = state.players[0]!
  player.minorHand = cards.minorHand
  player.occupationHand = cards.occupationHand
  player.occupationPlayed = []
  player.minorPlayed = []
  player.improvements = []
  Object.assign(player.resources, { wood: cards.wood, food: 2, grain: 1 })
  player.supplyTokensConsumed = { stable: 3 }
}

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

const record = async (name: string, session: GameSession, choice: SessionResponse, blocked: SessionResponse) => {
  const atChoice = wait(choice, 'choice')
  const atBlock = wait(blocked, 'engine-blocked')
  assert.deepEqual(atBlock.allowedCommands, ['undoStep', 'undoAction'])
  const cursor = session.createSessionPrivateCursor()
  const scopes = cursor.provisionalContinuationScopes as unknown as Array<Record<string, unknown>>
  assert.deepEqual(scopes.map(scope => [scope.fallbackCommand, scope.guarded]), [['undoAction', false]], `${name} rests with one fallback scope`)
  assert.deepEqual(cursor.history.map(entry => entry.seat), [0], `${name} keeps the producer's seated entry`)
  return {
    playerCount: session.state.players.length,
    choice: { sourceCard: atChoice.sourceCard ?? null, options: optionValues(atChoice), ...admission(atChoice) },
    blocked: admission(atBlock),
    ...(await store(session, name)),
  }
}

const moonshine = async () => {
  const session = createWorkSession({ seed: 42, options: { playerCount: 4 }, configure: blockedPlayer({
    minorHand: ['B003_Moonshine'], occupationHand: ['B149_OpenAirFarmer'], wood: 0,
  }) })
  try {
    let response = session.takeAction(0, 'meeting-place')
    const improvement = optionValues(wait(response, 'choice')).find(value => value.startsWith('action-improvement-'))
    if (improvement) response = session.resolveChoice(0, improvement)
    if (response.interaction.stateId === 'wait' && response.interaction.sourceCard !== 'B003_Moonshine') response = session.resolveChoice(0, 'B003_Moonshine')
    const choice = response
    assert.equal(wait(choice, 'choice').sourceCard, 'B003_Moonshine')
    assert.equal(session.state.pendingUndoBoundary, true)
    return await record('moonshine', session, choice, session.resolveChoice(0, 'play'))
  } finally {
    session.dispose()
  }
}

const paperKnife = async () => {
  const selected = ['B149_OpenAirFarmer', 'A116_WoodCutter', 'A117_WoodCarrier']
  const session = createWorkSession({ seed: 1, options: { playerCount: 4 }, configure: blockedPlayer({
    minorHand: ['A003_PaperKnife'], occupationHand: [...selected], wood: 1,
  }) })
  try {
    let response = session.takeAction(0, 'meeting-place')
    const improvement = optionValues(wait(response, 'choice')).find(value => value.startsWith('action-improvement-'))
    if (improvement) response = session.resolveChoice(0, improvement)
    wait(response, 'selection')
    const choice = session.commitSelectionChoice(0, { cardIds: selected })
    assert.equal(wait(choice, 'choice').sourceCard, 'A003_PaperKnife')
    assert.equal(session.state.players[0]!.cardStates.A003_PaperKnife?.privateData?.pick, 'B149_OpenAirFarmer')
    const play = optionValues(wait(choice, 'choice')).find(value => value !== '__skip__')!
    return await record('paper-knife', session, choice, session.resolveChoice(0, play))
  } finally {
    session.dispose()
  }
}

const rooms = { moonshine: await moonshine(), 'paper-knife': await paperKnife() }
const target = process.env.FALLBACK_SCOPE_FIXTURE ?? process.argv[2]
assert.ok(target, 'Pass the output .json.gz path')
mkdirSync(dirname(target), { recursive: true })
writeFileSync(target, gzipSync(`${JSON.stringify({ producer, blob, rooms })}\n`))
process.stdout.write(`${target}: ${Object.keys(rooms).join(', ')}\n`)
