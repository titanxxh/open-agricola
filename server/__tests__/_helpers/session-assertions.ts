import assert from 'node:assert/strict'
import type { GameSession, SessionResponse } from '../../game/authoritative-session'
import type { ActionChoiceOption } from '../../../shared/contract/types'
import { interactionRecipientPlayerId } from '../../../shared/session/interaction-state-adapter'
import { forkSession } from './session-fixtures'

export function getChoiceOptions(response: Pick<SessionResponse, 'interaction'>): ActionChoiceOption[] {
  const interaction = response.interaction
  if (interaction.stateId !== 'wait') return []
  const request = interaction.request
  switch (request.kind) {
    case 'choice':
    case 'select-trigger': return request.options
    case 'farm-select':
    case 'selection': return request.options ?? []
    default: return []
  }
}

export function confirmNext(session: GameSession, response: SessionResponse): SessionResponse {
  assert.equal(response.ok, true, response.error)
  assert.ok(response.interaction.stateId === 'wait')
  const request = response.interaction.request
  assert.ok(request.kind === 'confirm-next-player')
  const result = session.resolveChoice(request.nextPlayerIndex, 'confirm')
  assert.equal(result.ok, true, result.error)
  return result
}

export function passPreparationExchanges(session: GameSession, initial: SessionResponse): SessionResponse {
  let response = initial
  for (let step = 0; step < 8 && response.interaction.stateId === 'wait'
    && response.interaction.request.kind === 'select-trigger'; step++) {
    const options = response.interaction.request.options
    const enabled = options.filter(option => option.value !== '__pass__')
    if (enabled.some(option => option.labelKey !== 'actions.exchange.name')) break
    const pass = options.find(option => option.value === '__pass__')
    assert.ok(pass, JSON.stringify(response.interaction))
    response = session.resolveChoice(response.interaction.playerIndex, pass.value)
    assert.equal(response.ok, true, response.error)
  }
  return response
}

export function assertRejectedUnchanged(session: GameSession, command: () => SessionResponse): SessionResponse {
  const current = session.getState()
  const before = JSON.stringify({ state: current.state, interaction: current.interaction, scores: current.scores })
  const response = command()
  assert.equal(response.ok, false)
  assert.equal(JSON.stringify({ state: response.state, interaction: response.interaction, scores: response.scores }), before)
  return response
}

export function assertContinueLocked(session: GameSession): SessionResponse {
  const { interaction } = session.getState()
  assert.ok(interaction.stateId === 'wait', JSON.stringify(interaction))
  assert.equal(interaction.promptKey, 'ui.interactionBeforeAnytime')
  assert.deepEqual(interaction.request, { kind: 'choice', options: [
    { value: 'continue', labelKey: 'ui.interactionContinue', disabled: true, disabledReasonKey: 'ui.interactionTriggerUnavailable' },
  ] })
  assert.ok(interaction.allowedCommands.includes('undoStep') || interaction.allowedCommands.includes('undoAction'))
  return assertRejectedUnchanged(session, () => session.resolveChoice(interaction.playerIndex, 'continue'))
}

export function undoRuleSnapshot(response: SessionResponse): string {
  const { publicEventArchive: _archive, nextPublicEventArchivePacketSeq: _sequence, ...state } = response.state
  return JSON.stringify({ state, scores: response.scores })
}

export function assertUndoRestored(before: string, after: SessionResponse): void {
  assert.equal(after.ok, true, after.error)
  assert.deepEqual(JSON.parse(undoRuleSnapshot(after)), JSON.parse(before))
  const packet = after.state.publicEventArchive.at(-1)
  assert.ok(packet?.type === 'publicEvents.canceled')
  assert.equal(packet.reason, 'undoAction')
}

export function getFarmSelection(response: SessionResponse) {
  const interaction = response.interaction
  return interaction.stateId === 'wait' && interaction.request.kind === 'farm-select'
    ? interaction.request.farm : undefined
}

export function expectFarmSelection(response: SessionResponse) {
  assert.ok(response.interaction.stateId === 'wait', JSON.stringify(response.interaction))
  assert.ok(response.interaction.request.kind === 'farm-select', JSON.stringify(response.interaction))
  return response.interaction.request.farm
}

export function assertEmptyAccumulationRejected(session: GameSession, actor: number, spaceId: string): SessionResponse {
  let current = session.getState()
  if (current.interaction.stateId === 'wait' && current.interaction.request.kind === 'confirm-next-player') current = confirmNext(session, current)
  assert.equal(current.interaction.stateId, 'idle', JSON.stringify(current.interaction))
  assert.equal(current.state.currentPlayerIndex, actor)
  const space = current.state.actionSpaces.find(candidate => candidate.id === spaceId)
  assert.ok(space)
  assert.ok(Object.values(space.resources).every(amount => amount === 0), JSON.stringify(space.resources))
  assert.equal(session.getActionAvailability(actor)[spaceId], false)
  return assertRejectedUnchanged(session, () => session.takeAction(actor, spaceId))
}

export function expectTileFarmSelection(response: SessionResponse, kind: 'plow' | 'room' | 'stable') {
  const farm = expectFarmSelection(response)
  assert.ok(farm.farmType === 'plow' || farm.farmType === 'room' || farm.farmType === 'stable')
  assert.equal(farm.farmType, kind)
  return farm
}

export function waitingSeatOf(session: GameSession): number {
  const playerIds = session.state.players.map(player => player.id)
  const recipient = interactionRecipientPlayerId(session.getInteraction(), playerIds)
  return recipient === null ? session.state.currentPlayerIndex : playerIds.indexOf(recipient)
}

export function undoHistorySeats(session: GameSession): Array<number | undefined> {
  return session.createSessionPrivateCursor().history.map(entry => entry.seat)
}

export function undoAvailability(response: SessionResponse) {
  return {
    undoCommands: response.interaction.allowedCommands.filter(command => command === 'undoStep' || command === 'undoAction'),
    historyLength: response.historyLength,
    hasActionStartSnapshot: response.hasActionStartSnapshot,
  }
}

const answersForBlockedHost = (response: SessionResponse): boolean => response.interaction.stateId === 'wait' &&
  (response.interaction.request.kind === 'engine-blocked' || response.interaction.promptKey === 'ui.interactionBeforeAnytime')

export function assertUndoInvariants(
  session: GameSession,
  response: SessionResponse,
  prepareFork?: (fork: GameSession) => void,
): void {
  const fresh = session.getState()
  assert.deepEqual(undoAvailability(response), undoAvailability(fresh), 'the command response disagrees with a fresh state read')
  const seats = new Set(undoHistorySeats(session))
  assert.ok(seats.size <= 1, 'the undo history mixes seats')
  if (seats.size === 1 && !answersForBlockedHost(fresh)) {
    assert.deepEqual([...seats], [waitingSeatOf(session)], 'the undo history belongs to a seat the Session does not wait on')
  }
  for (const command of ['undoStep', 'undoAction'] as const) {
    if (!fresh.interaction.allowedCommands.includes(command)) {
      const rejected = assertRejectedUnchanged(session, () => session[command]())
      assert.deepEqual(undoAvailability(rejected), undoAvailability(fresh), `a rejected ${command} changed undo availability`)
      continue
    }
    const fork = forkSession(session, prepareFork)
    try {
      assert.deepEqual(undoAvailability(fork.getState()), undoAvailability(fresh), 'a restored session lost its undo history')
      const seat = waitingSeatOf(fork)
      assert.equal(seat, waitingSeatOf(session), 'a restored session moved the waiting seat')
      const undone = fork[command]()
      assert.equal(undone.ok, true, `${command}: ${undone.error}`)
      if (!answersForBlockedHost(fresh)) assert.equal(waitingSeatOf(fork), seat, `${command} moved the waiting seat`)
    } finally {
      fork.dispose()
    }
  }
}

export function observeUndo(session: GameSession, prepareFork?: (fork: GameSession) => void) {
  return (command: () => SessionResponse): SessionResponse => {
    const response = command()
    assertUndoInvariants(session, response, prepareFork)
    return response
  }
}
